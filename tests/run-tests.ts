const root = new URL("../", import.meta.url).pathname;
// The server gate requires explicit paths, while ordinary invocations discover the suite.
const selectedFiles = Bun.argv.slice(2);
const testFiles = selectedFiles.length > 0
  ? selectedFiles
  : ["tests", "models"].flatMap(directory =>
      Array.from(new Bun.Glob(`${directory}/**/*.test.ts`).scanSync(root), path => `./${path}`),
    ).sort();

if (testFiles.length === 0) throw new Error("No runtime test files found.");
const testWorkerCount = 4;
const result = Bun.spawnSync([process.execPath, "test", `--parallel=${testWorkerCount}`, ...testFiles], {
  cwd: root,
  env: { ...process.env, CITY_LIBRARY_PARALLEL_TESTS: "1" },
  stdout: "inherit",
  stderr: "inherit",
});
process.exit(result.exitCode ?? 1);
