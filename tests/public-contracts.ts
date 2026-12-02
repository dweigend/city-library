const args = Bun.argv.slice(2);
const targets = args.includes("--targets");
const city = args.includes("--city");
const quadLayouts = args.includes("--quad-layouts");
if (new Set(args).size !== args.length ||
    args.some(arg => !["--city", "--quad-layouts", "--targets"].includes(arg)) ||
    (quadLayouts && (city || targets))) {
  throw new Error("Use --city, --quad-layouts, --targets or --city --targets.");
}

const patterns = targets
  ? [city ? "tests/targets/city-simulation/[0-9][0-9]-*.ts" : "tests/targets/*/[0-9][0-9]-*.ts"]
  : ["tests/public-contracts/**/*.ts", "tests/ui/**/*.ts"];
const scripts = patterns.flatMap(pattern => [...new Bun.Glob(pattern).scanSync()]).sort().filter(path => {
  const name = path.split("/").at(-1)!;
  // Shared fixtures, compile-only types and browser harnesses are not standalone scripts.
  if (path.includes("/fixtures/") || /^(?:assertions|browser-harness|helpers?|types)\.ts$|(?:-types|\.(?:test|d))\.ts$/.test(name)) {
    return false;
  }
  if (targets) return true;
  if (city) return path === "tests/public-contracts/09-city-model-composition.ts";
  if (quadLayouts) return path === "tests/public-contracts/06-planar-and-layouts.ts";
  return true;
});
if (scripts.length === 0) throw new Error("No public contracts matched the requested capability.");
const minimumDefaultContractCount = 16;
if (args.length === 0 && scripts.length < minimumDefaultContractCount) {
  throw new Error(`Expected at least ${minimumDefaultContractCount} public contracts, found ${scripts.length}.`);
}

const elapsed = (start: number) => `${((performance.now() - start) / 1000).toFixed(3)}s`;
const start = performance.now();
const failures: string[] = [];
for (const path of scripts) {
  const scriptStart = performance.now();
  // Svelte session contracts exercise the client scheduler without mounting a browser.
  const flags = path.startsWith("tests/ui/") ? ["--conditions=browser"] : [];
  const child = Bun.spawn([process.execPath, ...flags, path], { stdout: "inherit", stderr: "inherit" });
  const exitCode = await child.exited;
  if (exitCode !== 0) failures.push(`${path} (exit ${exitCode}, signal ${child.signalCode ?? "none"})`);
  console.log(`${exitCode === 0 ? "PASS" : "FAIL"} ${path} (${elapsed(scriptStart)})`);
}
console.log(`${scripts.length - failures.length}/${scripts.length} contracts passed in ${elapsed(start)}.`);
if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
}
