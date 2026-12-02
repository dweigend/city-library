/** Validate the binding selection and render evidence-backed delivery progress. */
import { createHash } from "node:crypto";
import { dirname, join, normalize } from "node:path/posix";
import documentMappings from "../../docs/development/document-path-migration.json";
import scriptMappings from "../../docs/development/naming-path-mappings.json";

import namingIntegration from "../../docs/development/main-naming-integration-receipt.json";
import namingCompletion from "../../docs/development/naming-completion-receipt.json";

const namingPaths: Readonly<Record<string, string>> = namingCompletion.paths;
const evidencePaths: Readonly<Record<string, string>> = { ...documentMappings.paths, ...scriptMappings.paths, ...namingCompletion.paths, ...Object.fromEntries(namingIntegration.records.map(record => [record.source, record.destination])) };
function resolveEvidencePath(path: string): string {
  const source = Object.keys(evidencePaths).sort((a, b) => b.length - a.length).find(source => path === source || path.startsWith(`${source}/`));
  return source ? (namingPaths[evidencePaths[source]!] ?? evidencePaths[source]!) + path.slice(source.length) : path;
}

const root = "models/catalog";
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const stages = ["selected", "source-audited", "contract-frozen", "implemented", "headless-verified", "browser-verified", "baseline-compared", "research-verified", "reviewed"] as const;
export type Stage = typeof stages[number];
export interface Milestone { done: boolean; evidence: string[]; basis?: string }
export interface ProgressRow {
  path: string; slug: string; batch: string;
  stages: Record<Stage, Milestone>;
  blockers: string[];
}
type SharedEvidence = {
  scope: readonly string[];
  excludedSlugs?: readonly string[];
  reports: readonly (readonly [directory: string, stages: readonly Stage[], ...files: string[]])[];
};

// Shared receipts document particular batches or models and specific checks.
const catalogAcceptance = `${root}/acceptance/`;
const labAcceptance = "ui/model-lab/acceptance/";
const pendingAtIntegration = ["giant-component", "small-worlds", "team-assembly", "climate-change", "erosion"];
const gridSourceAudit = `${catalogAcceptance}selected-grid-batch-source-audit.md`;
const sharedEvidence: readonly SharedEvidence[] = [
  { scope: ["B08", "B09"], reports: [
    [catalogAcceptance, ["implemented"], "catalog-integration-reconciliation.md"],
  ] },
  { scope: ["crystallization-basic"], reports: [
    [catalogAcceptance, ["baseline-compared", "contract-frozen", "headless-verified", "implemented", "source-audited"], "catalog-integration-reconciliation.md"],
  ] },
  { scope: ["diffusion-on-a-directed-network"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "directed-diffusion-browser-report.md"],
  ] },
  { scope: ["preferential-attachment", "voting", "wealth-distribution", "wolf-sheep-predation"], reports: [
    [catalogAcceptance, ["headless-verified"], "netlogo-web-catalog-evidence.md"],
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "reference-refresh-evidence/manifest.json"],
    [labAcceptance, ["baseline-compared", "browser-verified"], "agent-lab-browser-evidence.md", "reference-refresh-browser.md", "reference-ui-followup.md"],
    [labAcceptance, ["browser-verified", "source-audited"], "agent-lab-evidence.md"],
    [labAcceptance, ["contract-frozen"], "agent-lab-examples.md"],
  ] },
  { scope: ["segregation"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified", "headless-verified"], "netlogo-web-catalog-evidence.md"],
  ] },
  { scope: ["B01", "B02", "B03", "B04", "B05", "B06", "B07", "B11", "B17", "B18", "B19"],
    excludedSlugs: [...pendingAtIntegration, "blood-sugar-regulation", "crystallization-basic"], reports: [
    [catalogAcceptance, ["headless-verified"], "selected-105-integration-evidence/checks.json"],
  ] },
  { scope: ["B01", "B02", "B03", "B04", "B05", "B06", "B11", "B17", "B18", "B19"],
    excludedSlugs: [...pendingAtIntegration, "crystallization-basic"], reports: [
    [catalogAcceptance, ["headless-verified"], "selected-95-integration-evidence/checks.json"],
  ] },
  { scope: ["B07"], reports: [
    [catalogAcceptance, ["baseline-compared"], "selected-biology-evidence/browser-observations.json"],
    [catalogAcceptance, ["headless-verified"], "selected-biology-evidence/final-check-03.log", "selected-biology-evidence/final-checks.json", "selected-biology-handoff.md"],
    [catalogAcceptance, ["browser-verified"], "selected-biology-evidence/images.sha256", "selected-biology-evidence/status-fix.json"],
    [catalogAcceptance, ["contract-frozen"], "selected-biology-examples.sha256"],
    [catalogAcceptance, ["source-audited"], "selected-biology-source-audit.json"],
  ] },
  { scope: ["muscle-development"], reports: [
    [catalogAcceptance, ["headless-verified"], "selected-biology-integration-evidence/verify-muscle-tail.ts"],
  ] },
  { scope: ["autumn", "chloroplasts-and-food", "fur", "honeycomb", "membrane-formation", "slime", "sunflower-emergent", "tumor"], reports: [
    [catalogAcceptance, ["contract-frozen", "source-audited"], "selected-biology-source-audit.md"],
  ] },
  { scope: ["blood-sugar-regulation", "muscle-development"], reports: [
    [catalogAcceptance, ["source-audited"], "selected-biology-source-audit.md"],
  ] },
  { scope: ["brians-brain", "ca-1d-elementary", "ca-continuous", "ca-stochastic", "cyclic-ca", "hex-cell-aggregation", "smoothlife", "turing-machine-2d", "vants"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified", "headless-verified", "implemented"], "selected-cellular-integration.md"],
    [catalogAcceptance, ["contract-frozen", "source-audited"], "selected-cellular-plan.md"],
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "selected-cellular-report.md"],
  ] },
  { scope: ["B18"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "selected-computing-evidence.md", "selected-computing-integration.md"],
    [catalogAcceptance, ["contract-frozen"], "selected-computing-freeze.md", "selected-computing-source-integration.md"],
    [catalogAcceptance, ["headless-verified"], "selected-computing-headless-evidence/checks.json"],
    [catalogAcceptance, ["headless-verified", "implemented"], "selected-computing-headless-integration.md"],
    [catalogAcceptance, ["browser-verified"], "selected-computing-root-followup.md"],
    [catalogAcceptance, ["source-audited"], "selected-computing/sources.json"],
  ] },
  { scope: ["B01", "B05", "B06", "B17", "B18", "B19", "fire", "percolation",
      "urban-suite-path-dependence", "urban-suite-positive-feedback", "urban-suite-structure-from-randomness-1"],
    excludedSlugs: pendingAtIntegration, reports: [
    [catalogAcceptance, ["headless-verified"], "selected-ecology-integration-evidence/checks.json"],
  ] },
  { scope: ["B06"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified", "headless-verified", "implemented"], "selected-ecology-integration.md"],
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "selected-ecology-report.md"],
    [catalogAcceptance, ["contract-frozen", "source-audited"], "selected-ecology-source-audit.md"],
    [catalogAcceptance, ["contract-frozen"], "selected-ecology-source-integration.md"],
    [catalogAcceptance, ["source-audited"], "selected-ecology-sources.json"],
  ] },
  { scope: ["B03"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "selected-economics-browser.md"],
    [catalogAcceptance, ["browser-verified"], "selected-economics-evidence/final-bundle-confirmations.json", "selected-economics-evidence/screenshots.json"],
    [catalogAcceptance, ["headless-verified"], "selected-economics-evidence/focused-tests.log", "selected-economics-validation.md"],
    [catalogAcceptance, ["baseline-compared"], "selected-economics-evidence/original-final-observations.json"],
    [catalogAcceptance, ["contract-frozen"], "selected-economics-examples.sha256"],
    [catalogAcceptance, ["source-audited"], "selected-economics-source-audit.md"],
  ] },
  { scope: ["fire", "life", "percolation"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified", "headless-verified", "implemented"], "selected-grid-batch-report.md", "selected-grid-batch-source-audit.md"],
  ] },
  { scope: ["gis-general-examples", "nw-general-examples"], reports: [
    [catalogAcceptance, ["source-audited"], "selected-host-capabilities-evidence/SHA256SUMS", "selected-host-capabilities.md"],
  ] },
  { scope: ["gis-general-examples"], reports: [
    [catalogAcceptance, ["source-audited"], "selected-host-capabilities-evidence/gis-general-examples-source-audit.json"],
  ] },
  { scope: ["nw-general-examples"], reports: [
    [catalogAcceptance, ["source-audited"], "selected-host-capabilities-evidence/nw-general-examples-source-audit.json"],
  ] },
  { scope: ["crystallization-basic", "dla", "heat-diffusion", "interstitial-diffusion", "ising", "sand", "sandpile", "solid-diffusion"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "selected-materials-browser.md"],
    [catalogAcceptance, ["contract-frozen"], "selected-materials-examples.sha256"],
    [catalogAcceptance, ["source-audited"], "selected-materials-source-audit.md"],
  ] },
  { scope: ["dla", "ising", "sandpile", "solid-diffusion"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified", "contract-frozen", "headless-verified", "implemented", "source-audited"], "selected-materials-integration.md"],
  ] },
  { scope: ["crystallization-basic", "heat-diffusion", "interstitial-diffusion", "sand"], reports: [
    [catalogAcceptance, ["baseline-compared", "contract-frozen", "headless-verified", "implemented", "source-audited"], "selected-materials-integration.md"],
    [labAcceptance, ["browser-verified"], "materials-canvas-diagnosis.md"],
  ] },
  { scope: ["diffusion-on-a-directed-network", "virus-on-a-network"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "selected-network-evidence/SHA256SUMS.json"],
  ] },
  { scope: ["B17"], reports: [
    [catalogAcceptance, ["baseline-compared"], "selected-probability-evidence.md"],
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "selected-probability-geometry-remediation.md", "selected-probability-remediation.md"],
    [catalogAcceptance, ["browser-verified", "headless-verified", "implemented"], "selected-probability-integration.md"],
  ] },
  { scope: ["B02"], reports: [
    [catalogAcceptance, ["headless-verified"], "selected-social-evidence/frozen-examples.log"],
    [catalogAcceptance, ["contract-frozen"], "selected-social-example-SHA256SUMS"],
    [catalogAcceptance, ["baseline-compared", "browser-verified", "headless-verified", "implemented"], "selected-social-format-report.md"],
    [catalogAcceptance, ["baseline-compared", "browser-verified", "contract-frozen", "headless-verified", "implemented", "source-audited"], "selected-social-integration.md"],
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "selected-social-report.md"],
    [catalogAcceptance, ["source-audited"], "selected-social-source-audit.md", "selected-social-sources.json"],
  ] },
  { scope: ["paths", "taxi-cabs", "traffic-2-lanes", "traffic-basic", "traffic-grid", "traffic-grid-goal", "traffic-intersection"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "selected-transport-browser-report.md"],
    [catalogAcceptance, ["baseline-compared", "browser-verified", "contract-frozen", "headless-verified", "implemented", "source-audited"], "selected-transport-integration.md"],
    [catalogAcceptance, ["contract-frozen", "source-audited"], "selected-transport-source-audit.md"],
    [catalogAcceptance, ["contract-frozen"], "selected-transport/frozen-SHA256SUMS"],
    [catalogAcceptance, ["baseline-compared"], "selected-transport/original-observations.json"],
    [catalogAcceptance, ["browser-verified"], "selected-transport/target-observations.json"],
  ] },
  { scope: ["traffic-grid", "traffic-grid-goal"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified", "headless-verified", "implemented"], "selected-transport-grid-goal-remediation.md"],
  ] },
  { scope: ["urban-suite-tijuana-bordertowns"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified", "headless-verified", "implemented"], "tijuana-integration.md"],
    [catalogAcceptance, ["baseline-compared", "contract-frozen"], "tijuana-reference-browser.md"],
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "tijuana-target-browser.md"],
  ] },
  { scope: ["urban-suite-awareness", "urban-suite-recycling"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "urban-awareness-recycling-browser-report.md", "urban-reference-browser.md", "urban-reference-evidence/SHA256SUMS.json", "urban-target-evidence/SHA256SUMS.json"],
    [catalogAcceptance, ["headless-verified"], "urban-pollution-browser-report.md"],
  ] },
  { scope: ["urban-suite-path-dependence", "urban-suite-positive-feedback"], reports: [
    [catalogAcceptance, ["headless-verified"], "urban-cells-browser-report.md"],
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "urban-feedback-path-browser-report.md"],
  ] },
  { scope: ["urban-suite-cells"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified", "headless-verified"], "urban-cells-browser-report.md"],
  ] },
  { scope: ["urban-suite-cells", "urban-suite-path-dependence", "urban-suite-positive-feedback"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "urban-feedback-reference-browser.md"],
  ] },
  { scope: ["urban-suite-economic-disparity", "urban-suite-sprawl-effect", "urban-suite-structure-from-randomness-1", "urban-suite-structure-from-randomness-2"], reports: [
    [catalogAcceptance, ["browser-verified", "headless-verified", "implemented"], "urban-landscape-integration.md"],
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "urban-landscape-target-browser.md"],
    [catalogAcceptance, ["baseline-compared", "contract-frozen"], "urban-remaining-four-reference-browser.md"],
  ] },
  { scope: ["urban-suite-pollution"], reports: [
    [catalogAcceptance, ["baseline-compared", "browser-verified", "headless-verified"], "urban-pollution-browser-report.md"],
    [catalogAcceptance, ["baseline-compared", "browser-verified"], "urban-pollution-evidence/SHA256SUMS.json"],
  ] },
];

const runtimeTestPath = /^tests\/[\w-]+\.test\.ts$/;
const publicContractPath = /^tests\/public-contracts\/(?:[\w-]+\/)*[\w-]+\.ts$/;
const testTranspiler = new Bun.Transpiler({ loader: "ts" });

function supportsSharedStage(file: string, row: ProgressRow, stage: Stage): boolean {
  return sharedEvidence.some(({ scope, excludedSlugs, reports }) =>
    (scope.includes(row.slug) || scope.includes(row.batch)) &&
    !excludedSlugs?.includes(row.slug) &&
    reports.some(([directory, supportedStages, ...files]) =>
      supportedStages.includes(stage) &&
      file.startsWith(directory) &&
      files.includes(file.slice(directory.length)),
    ),
  );
}

function isBrowserEvidence(file: string, row: ProgressRow): boolean {
  // The grid source audit records source provenance and links to the browser report.
  if (file === gridSourceAudit) return false;
  const { slug } = row;
  const dossier = `models/${slug}/evidence/`;
  if (file.startsWith(dossier)) {
    const artifact = file.slice(dossier.length);
    return /(?:^|\/)[\w-]*browser[\w-]*\.md$/.test(artifact) ||
      /^selected-grid-batch-evidence\/[\w-]+\.png$/.test(artifact) ||
      /^netlogo-catalog-evidence\/[\w-]+\.png$/.test(artifact) ||
      artifact === `selected-biology-${slug}.md` ||
      artifact === `selected-social-evidence/${slug}-target.json`;
  }
  if (file === "models/virus/evidence/virus-network-browser-report.md") {
    return slug === "virus-on-a-network";
  }
  return supportsSharedStage(file, row, "browser-verified");
}

function supportsStage(file: string, row: ProgressRow, stage: Stage): boolean {
  if (!file || normalize(file) !== file || file.includes("\\") || file.startsWith("/")) return false;
  if (stage === "selected") return file === `${root}/selection/selection.json`;

  const { slug } = row;
  const owningModel = `models/${slug}/`;
  if (stage === "browser-verified") {
    if (file === gridSourceAudit) return supportsSharedStage(file, row, stage);
    return file === `${owningModel}model.ts` || file === `${owningModel}ui.ts` || isBrowserEvidence(file, row);
  }
  if (file.startsWith(owningModel)) {
    if (stage === "research-verified") return file === `${owningModel}research.json`;
    if (stage === "reviewed") return file.startsWith(`${owningModel}evidence/`) && file.endsWith(".md");
    return true;
  }
  if (stage === "research-verified") {
    return file === `${root}/research/${slug}.json` ||
      file === `${root}/research/status.json` ||
      file === `${catalogAcceptance}research-integration.md`;
  }
  // This report predates the separate network model and still lives in the Virus dossier.
  if (file === "models/virus/evidence/virus-network-browser-report.md") {
    return slug === "virus-on-a-network" && stage === "baseline-compared";
  }
  if (supportsSharedStage(file, row, stage)) return true;
  if (stage === "source-audited") {
    if (file.startsWith(`${root}/reference-sources/${slug}/`) ||
        file === `${root}/research/sources/computing/${slug}.nlogox`) return true;
  }
  if (stage === "source-audited" || stage === "contract-frozen") {
    if (/^docs\/development\/(?:selected-[\w-]+-contracts?|netlogo-grid-batch-contract)\.md$/.test(file)) return true;
  }
  if (stage === "contract-frozen") {
    if (file === `${root}/contracts/${slug}.md` || file === `tests/targets/${slug}/SHA256SUMS`) return true;
  }
  if (stage === "source-audited" || stage === "contract-frozen" || stage === "baseline-compared") {
    if (file === "docs/development/netlogo-reference-sources.md") return true;
  }
  if (stage === "contract-frozen" || stage === "implemented" || stage === "headless-verified") {
    const resolved = resolveEvidencePath(file);
    if (publicContractPath.test(file) || publicContractPath.test(resolved) ||
        runtimeTestPath.test(file) || runtimeTestPath.test(resolved)) return true;
  }
  if (stage === "reviewed") {
    return slug === "segregation" && (
      file === "docs/development/verification/indexed-occupancy-review.md" ||
      file === `${catalogAcceptance}research-integration.md`
    );
  }
  return false;
}

export function validateProgressRow(row: ProgressRow): void {
  if (!Array.isArray(row.blockers) || row.blockers.some(value => typeof value !== "string"))
    throw new Error(`Invalid blockers: ${row.path}`);
  for (const stage of stages) {
    const milestone = row.stages[stage];
    if (!milestone || typeof milestone.done !== "boolean" || !Array.isArray(milestone.evidence) || milestone.evidence.some(file => typeof file !== "string") || (milestone.done && milestone.evidence.length === 0))
      throw new Error(`Missing evidence for ${stage}: ${row.path}`);
  }
  for (const stage of ["headless-verified", "browser-verified", "baseline-compared", "reviewed"] as const)
    if (row.stages[stage].done && !row.stages.implemented.done)
      throw new Error(`${stage} requires implementation: ${row.path}`);
  if (row.stages["research-verified"].done && !row.stages["research-verified"].evidence.some(file => (file === `models/${row.slug}/research.json` || file === `models/catalog/research/${row.slug}.json`)))
    throw new Error(`Research evidence must use the reserved research tree at the owning model dossier: ${row.path}`);
  const modelPath = `models/${row.slug}/model.ts`;
  if (row.stages.implemented.done && !row.stages.implemented.evidence.includes(modelPath))
    throw new Error(`Implementation evidence must include ${modelPath}: ${row.path}`);
  const uiPath = `models/${row.slug}/ui.ts`;
  for (const stage of ["source-audited", "contract-frozen", "headless-verified", "baseline-compared", "reviewed"] as const) {
    const milestone = row.stages[stage];
    if (milestone.done && !milestone.evidence.some(file => {
      const path = resolveEvidencePath(file);
      return path !== modelPath && path !== uiPath;
    })) {
      throw new Error(`${stage} requires non-source evidence: ${row.path}`);
    }
  }
  for (const stage of stages) {
    for (const file of row.stages[stage].evidence) {
      if (!supportsStage(file, row, stage))
        throw new Error(`Unrelated evidence for ${stage}: ${file} (${row.path})`);
    }
  }
  const browser = row.stages["browser-verified"];
  if (browser.done && !browser.evidence.some(file => isBrowserEvidence(file, row)))
    throw new Error(`Browser verification requires browser evidence: ${row.path}`);
}

export async function verifyProgressRowEvidence(row: ProgressRow): Promise<void> {
  validateProgressRow(row);
  for (const stage of stages) {
    for (const file of row.stages[stage].evidence) {
      const evidencePath = resolveEvidencePath(file);
      const evidence = Bun.file(evidencePath);
      if (!(await evidence.exists())) throw new Error(`Evidence missing: ${file}`);
      const isRuntimeTest = runtimeTestPath.test(file) || runtimeTestPath.test(evidencePath);
      const isPublicContract = publicContractPath.test(file) || publicContractPath.test(evidencePath);
      const isSharedContract = isPublicContract &&
        (supportsSharedStage(file, row, stage) || supportsSharedStage(evidencePath, row, stage));
      if (isRuntimeTest || (isPublicContract && !isSharedContract)) {
        const imports = testTranspiler.scanImports(await evidence.text());
        const modelDirectory = `models/${row.slug}/`;
        const importsModel = imports.some(({ path }) =>
          path.startsWith(".") && join(dirname(evidencePath), path).startsWith(modelDirectory),
        );
        if (!importsModel)
          throw new Error(`Unrelated evidence for ${stage}: ${file} (${row.path})`);
      }
    }
  }
}

export async function verifyProgress() {
  const selection = await Bun.file(`${root}/selection/selection.json`).json() as {
    total: number;
    sourceCatalog: { repositoryPath: string; sha256: string };
    provenance: { originalSelectionRepositoryPath: string; originalSelectionSha256: string };
    models: { catalogPath: string; slug: string; deliveryBatch: string }[];
  };
  const source = await Bun.file(selection.sourceCatalog.repositoryPath).text();
  if (sha256(source) !== selection.sourceCatalog.sha256) throw new Error("Browser catalog hash mismatch.");
  const original = await Bun.file(selection.provenance.originalSelectionRepositoryPath).text();
  if (sha256(original) !== selection.provenance.originalSelectionSha256) throw new Error("Original selection hash mismatch.");
  const originalSelection = JSON.parse(original) as { models: unknown[] };
  if (JSON.stringify(selection.models) !== JSON.stringify(originalSelection.models)) throw new Error("Binding selected membership/rationale/order changed.");
  const browser = JSON.parse(source) as { models: { catalogPath: string; disabled: boolean }[] };
  const available = new Map(browser.models.map(row => [row.catalogPath, row]));
  const inventory = await Bun.file(`${root}/inventory.json`).json() as { rows: { id: string; webStatus: string; scope: { selected: boolean } }[] };
  const captured = new Map(inventory.rows.map(row => [row.id, row]));
  if (selection.total !== 200 || selection.models.length !== 200 || new Set(selection.models.map(row => row.catalogPath)).size !== 200 || new Set(selection.models.map(row => row.slug)).size !== 200) throw new Error("Expected exactly 200 unique paths and slugs.");
  for (const row of selection.models)
    if (!available.has(row.catalogPath) || available.get(row.catalogPath)!.disabled || captured.get(row.catalogPath)?.webStatus !== "compiling" || !captured.get(row.catalogPath)!.scope.selected)
      throw new Error(`Selected source unavailable: ${row.catalogPath}`);
  if (inventory.rows.length !== 550 || inventory.rows.filter(row => row.scope.selected).length !== 200) throw new Error("Expected 200 selected and 350 outside-current-scope rows.");
  const progress = await Bun.file(`${root}/progress.json`).json() as { rows: ProgressRow[] };
  const paths = new Map(selection.models.map(row => [row.catalogPath, row]));
  if (progress.rows.length !== 200 || new Set(progress.rows.map(row => row.path)).size !== 200) throw new Error("Progress ledger must have 200 unique selected rows.");
  for (const row of progress.rows) {
    const selected = paths.get(row.path);
    if (!selected || selected.slug !== row.slug || selected.deliveryBatch !== row.batch) throw new Error(`Progress identity mismatch: ${row.path}`);
    await verifyProgressRowEvidence(row);
    if (row.stages.implemented.done && !(await Bun.file(`models/${row.slug}/ui.ts`).exists()))
      throw new Error(`Model UI missing: ${row.slug}`);
    if (!row.stages.selected.done) throw new Error(`Selected stage missing: ${row.path}`);
  }
  return progress.rows;
}

async function report() {
  const rows = await verifyProgress();
  const counts = Object.fromEntries(stages.map(stage => [stage, rows.filter(row => row.stages[stage].done).length]));
  const complete = rows.filter(row => stages.every(stage => row.stages[stage].done) && row.blockers.length === 0).length;
  const summary = { selected: 200, outsideCurrentScope: 350, stages: counts, fullyVerified: complete, remainingAcceptance: 200 - complete };
  await Bun.write(`${root}/progress-summary.json`, JSON.stringify(summary, null, 2) + "\n");
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  await Bun.write(`${root}/progress.csv`, ["path,slug,batch," + stages.join(",") + ",complete,blockers", ...rows.map(row => [row.path, row.slug, row.batch, ...stages.map(stage => row.stages[stage].done ? "yes" : "pending"), stages.every(stage => row.stages[stage].done) && row.blockers.length === 0 ? "yes" : "pending", row.blockers.join("; ")].map(quote).join(","))].join("\n") + "\n");
  console.log(JSON.stringify(summary));
}
if (import.meta.main) {
  if (Bun.argv[2] === "report") await report();
  else if (Bun.argv[2] === "verify") { await verifyProgress(); console.log("Verified binding selection, 200 evidence ledgers and 350 outside-scope rows."); }
  else throw new Error("Usage: bun models/catalog/progress.ts verify | report");
}
