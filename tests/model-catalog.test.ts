import { expect, test } from "bun:test";
import { extract, sourceBlockers, widgetCounts } from "../models/catalog/sources.ts";
import { stages, validateProgressRow, verifyProgress, type ProgressRow } from "../models/catalog/progress.ts";

test("catalog counts only direct widgets and retains all code notice blocks", () => {
  expect(widgetCounts('<note><![CDATA[<plotfile>.pdf <plotfile>.jpg]]></note><plot><setup></setup><pen><update>plot 1</update></pen></plot><chooser><choice/></chooser><button/>')).toEqual({ note: 1, plot: 1, chooser: 1, button: 1 });
  const metadata = extract('<model><code><![CDATA[;; Copyright: 2011, J.C. Thiele\n\nto setup\nend\n\n; Public Domain:\n; To the extent possible under law, Uri Wilensky has waived all\n; copyright and related or neighboring rights to this model.]]></code><info></info><widgets></widgets></model>');
  expect(metadata.licenseNotice).toContain('J.C. Thiele');
  expect(metadata.licenseNotice).toContain('Public Domain');
  expect(metadata.licenseNotice).toContain('neighboring rights');
  expect(sourceBlockers({ extensions: ['sr'], includes: '"helpers.nls"', mechanismSignals: ['files'] })).toHaveLength(3);
  expect(sourceBlockers({ extensions: [], includes: null, mechanismSignals: ['grid'] })).toEqual([]);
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
