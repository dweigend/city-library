import { expect, test } from "bun:test";
import { extract, sourceBlockers, widgetCounts } from "../models/catalog/sources.ts";
import { stages, validateProgressRow, verifyProgress, verifyProgressRowEvidence, type ProgressRow } from "../models/catalog/progress.ts";

test("catalog counts only direct widgets and retains all code notice blocks", () => {
  expect(widgetCounts('<note><![CDATA[<plotfile>.pdf <plotfile>.jpg]]></note><plot><setup></setup><pen><update>plot 1</update></pen></plot><chooser><choice/></chooser><button/>')).toEqual({ note: 1, plot: 1, chooser: 1, button: 1 });
  const metadata = extract('<model><code><![CDATA[;; Copyright: 2011, J.C. Thiele\n\nto setup\nend\n\n; Public Domain:\n; To the extent possible under law, Uri Wilensky has waived all\n; copyright and related or neighboring rights to this model.]]></code><info></info><widgets></widgets></model>');
  expect(metadata.licenseNotice).toContain('J.C. Thiele');
  expect(metadata.licenseNotice).toContain('Public Domain');
  expect(metadata.licenseNotice).toContain('neighboring rights');
  expect(sourceBlockers({ extensions: ['sr'], includes: '"helpers.nls"', mechanismSignals: ['files'] })).toHaveLength(3);
  expect(sourceBlockers({ extensions: [], includes: null, mechanismSignals: ['grid'] })).toEqual([]);
});

test("catalog XML tags handle greater-than signs inside quoted attributes", () => {
  const metadata = extract(
    `<model description='a > b and version="fake"' version = '7.0.4'>
      <code note="a > b"><![CDATA[to setup
end]]></code>
      <widgets note='a > b'><button label="a > b"/><plot label='b > a'><pen/></plot></widgets>
    </model>`,
  );
  expect(metadata.netlogoVersion).toBe("7.0.4");
  expect(metadata.procedures).toEqual([{ name: "setup", reporter: false }]);
  expect(metadata.widgetCounts).toEqual({ button: 1, plot: 1 });
});

test("catalog XML ignores markup in comments and preserves comment syntax inside CDATA", () => {
  const metadata = extract(
    `<!-- <model version="fake"><code>to wrong</code></model> -->
    <model version="7.0.4">
      <!-- <code>to also-wrong</code> -->
      <code><![CDATA[to setup
  let xml "<widgets><slider/></widgets>"
  let sd "<systemDynamics>"
end
]]></code>
      <info><![CDATA[## COPYRIGHT AND LICENSE
<!-- license text -->]]></info>
      <!-- <widgets><plot/></widgets> -->
      <widgets><!-- <plot/> --><button/></widgets>
    </model>`,
  );
  expect(metadata.netlogoVersion).toBe("7.0.4");
  expect(metadata.procedures).toEqual([{ name: "setup", reporter: false }]);
  expect(metadata.licenseNotice).toBe("<!-- license text -->");
  expect(metadata.widgetCounts).toEqual({ button: 1 });
  expect(metadata.mechanismSignals).not.toContain("systemDynamics");
});

test("capture refuses to overwrite the accepted snapshot before network access", async () => {
  const before = await Bun.file('models/catalog/inventory.json').text();
  const child = Bun.spawn(['bun', 'models/catalog/sources.ts', 'capture'], { stdout: 'pipe', stderr: 'pipe' });
  expect(await child.exited).not.toBe(0);
  expect(await new Response(child.stderr).text()).toContain('Snapshot already exists');
  expect(await Bun.file('models/catalog/inventory.json').text()).toBe(before);
});

test("all binding selected paths have source identity and evidence-backed milestones", async () => {
  const rows = await verifyProgress();
  expect(rows).toHaveLength(200);
  expect(rows.filter(row => row.path.startsWith("Curricular Models/Urban Suite/"))).toHaveLength(11);
  for (const slug of ["preferential-attachment", "voting", "wolf-sheep-predation", "wealth-distribution", "segregation"])
    expect(rows.find(row => row.slug === slug)?.stages.implemented.done).toBe(true);
});

test("milestones cannot claim browser/runtime or research completion without their required basis", async () => {
  const source = (await verifyProgress())[0]!;
  const clone = (): ProgressRow => structuredClone(source);
  const invalid = clone();
  invalid.blockers = "pending" as unknown as string[];
  expect(() => validateProgressRow(invalid)).toThrow(/Invalid blockers/);
  for (const stage of ["headless-verified", "browser-verified", "baseline-compared", "reviewed"] as const) {
    const row = clone();
    row.stages.implemented.done = false;
    for (const candidate of stages) if (candidate !== stage && candidate !== "selected") row.stages[candidate].done = false;
    row.stages[stage] = { done: true, evidence: ["docs/development/model-acceptance.md"] };
    expect(() => validateProgressRow(row)).toThrow(/requires implementation/);
  }
  const research = clone();
  research.stages["research-verified"] = { done: true, evidence: ["docs/development/model-acceptance.md"] };
  expect(() => validateProgressRow(research)).toThrow(/reserved research tree/);
});

test("browser milestones require an in-scope browser record", async () => {
  const rows = await verifyProgress();
  const row = rows.find(row => row.slug === "preferential-attachment")!;
  row.stages["browser-verified"].evidence = ["models/preferential-attachment/model.ts"];
  expect(() => validateProgressRow(row)).toThrow(/requires browser evidence/);

  for (const file of [
    "README.md",
    "PLAN.md",
    "models/voting/model.ts",
    "models/catalog/acceptance/directed-diffusion-browser-report.md",
    "models/catalog/acceptance/netlogo-web-catalog-evidence.md",
  ]) {
    row.stages["browser-verified"].evidence = [file];
    expect(() => validateProgressRow(row)).toThrow(/Unrelated evidence for browser-verified/);
  }

  const fire = rows.find(row => row.slug === "fire")!;
  fire.stages["browser-verified"].evidence = ["models/catalog/acceptance/selected-grid-batch-source-audit.md"];
  expect(() => validateProgressRow(fire)).toThrow(/requires browser evidence/);
});

test("runtime test evidence must reference the owning model", async () => {
  const rows = await verifyProgress();
  const segregation = rows.find(row => row.slug === "segregation")!;
  for (const stage of ["headless-verified", "contract-frozen"] as const) {
    const row = structuredClone(segregation);
    row.stages[stage] = { done: true, evidence: ["tests/affine-map.test.ts"] };
    await expect(verifyProgressRowEvidence(row)).rejects.toThrow(`Unrelated evidence for ${stage}: tests/affine-map.test.ts`);
  }
});

test("public contract evidence must reference the owning model", async () => {
  const fire = (await verifyProgress()).find(row => row.slug === "fire")!;
  for (const contract of ["07-des-agenda-and-resources.ts", "01-world-lifecycle.ts"]) {
    const file = `tests/public-contracts/${contract}`;
    fire.stages["headless-verified"] = { done: true, evidence: [file] };
    await expect(verifyProgressRowEvidence(fire)).rejects.toThrow(`Unrelated evidence for headless-verified: ${file}`);
  }
});

test("model source alone cannot establish audit, contract, comparison or review milestones", async () => {
  const segregation = (await verifyProgress()).find(row => row.slug === "segregation")!;
  for (const stage of ["source-audited", "contract-frozen", "headless-verified", "baseline-compared", "reviewed"] as const) {
    const row = structuredClone(segregation);
    row.stages[stage] = { done: true, evidence: ["models/segregation/model.ts"] };
    expect(() => validateProgressRow(row)).toThrow(`${stage} requires non-source evidence`);
  }
  for (const file of [
    "models/segregation/source.nlogox",
    "models/segregation/evidence/segregation-target-setup.png",
    "models/segregation/evidence/research/segregation.nlogox",
  ]) {
    const invalidReview = structuredClone(segregation);
    invalidReview.stages.reviewed = { done: true, evidence: [file] };
    expect(() => validateProgressRow(invalidReview)).toThrow(`Unrelated evidence for reviewed: ${file}`);
  }
});
