import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

async function command(args: string[], cwd: string) {
  const child = Bun.spawn(args, { cwd, stdout: "inherit", stderr: "inherit" });
  const exitCode = await child.exited;
  if (exitCode !== 0) throw new Error(`${args.join(" ")} exited with ${exitCode}`);
}

const directory = await mkdtemp(join(tmpdir(), "city-library-consumer-"));
try {
  const packageDir = join(directory, "package");
  await mkdir(packageDir);
  await command(["bun", "pm", "pack", "--destination", packageDir], process.cwd());
  const archives = [...new Bun.Glob("*.tgz").scanSync(packageDir)];
  if (archives.length !== 1) throw new Error("Expected one package archive.");
  await writeFile(join(directory, "package.json"), JSON.stringify({
    private: true, type: "module", dependencies: { "city-library": `file:./package/${archives[0]}` },
  }));
  await command(["bun", "install", "--ignore-scripts"], directory);

  const source = `
import * as pkg from "city-library";
import { Agent, World, run, type RandomState, type Summary, type Tick } from "city-library";

const expected = [
  "Agenda", "Agent", "EventTrace", "Graph", "Grid", "Random", "Resource", "ServiceQueue",
  "Signal", "Store", "TimeWeighted", "World", "continuous", "geometry", "measurements",
  "run", "stats", "storage", "studies", "topology", "twoPhase",
];
const exports = Object.keys(pkg).sort();
if (JSON.stringify(exports) !== JSON.stringify(expected)) {
  throw Error("Unexpected packed runtime exports: " + exports.join(", "));
}
const world = World.create();
const resident = world.add(Agent.create({ visits: 0 }));
run(world, () => { resident.visits++; }, 2);
const tick: Tick = world.tick;
const summary: Summary = pkg.stats.describe([resident.visits]);
const state: RandomState = pkg.Random.create({ seed: 1 }).state;
if (tick.value !== 2 || summary.mean !== 2 || state.algorithm !== "mulberry32") {
  throw Error("Packed public workflow failed");
}
`;
  await writeFile(join(directory, "consumer.ts"), source);
  await writeFile(join(directory, "consumer.mjs"), new Bun.Transpiler({ loader: "ts", target: "node" }).transformSync(source));
  await command(["bun", "-e", `
    if (!import.meta.resolve("city-library").endsWith("/city-library/index.ts")) {
      throw Error("Expected the bun export condition");
    }
    await import("./consumer.ts");
  `], directory);
  await command(["node", "--input-type=module", "-e", `
    if (!import.meta.resolve("city-library").endsWith("/city-library/dist/index.js")) {
      throw Error("Expected the default export condition");
    }
    await import("./consumer.mjs");
  `], directory);

  await writeFile(join(directory, "tsconfig.json"), JSON.stringify({
    compilerOptions: {
      strict: true, target: "ESNext", module: "Preserve", moduleResolution: "bundler",
      noEmit: true, types: [], lib: ["ESNext"],
    },
    include: ["consumer.ts"],
  }));
  await command([resolve("node_modules/.bin/tsc"), "-p", "tsconfig.json"], directory);

  const entry = join(directory, "random.ts");
  await writeFile(entry, 'import { Random } from "city-library"; console.log(Random.create({ seed: 1 }).number());\n');
  const bundle = await Bun.build({ entrypoints: [entry], target: "bun", minify: true });
  const output = bundle.outputs[0];
  if (!bundle.success || !output || output.size === 0 || bundle.outputs.length !== 1) {
    throw new Error("Expected one packed Random bundle.", { cause: bundle.logs });
  }
  console.log(`PACK-01 Random-only minified Bun bundle: ${output.size} bytes`);
  const bundlePath = join(directory, "random.bundle.js");
  await Bun.write(bundlePath, output);
  const bundled = Bun.spawn(["bun", bundlePath], { cwd: directory, stdout: "pipe", stderr: "inherit" });
  if (await new Response(bundled.stdout).text() !== "0.6270739405881613\n" || await bundled.exited !== 0) {
    throw new Error("The Random-only bundle did not run the expected seeded draw.");
  }
  console.log("Packed consumer passed in Bun and Node ESM with ambient-free TypeScript declarations.");
} finally {
  await rm(directory, { recursive: true, force: true });
}
