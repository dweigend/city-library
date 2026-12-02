import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

async function command(args: string[], cwd: string) {
  const child = Bun.spawn(args, { cwd, stdout: "inherit", stderr: "inherit" });
  const exitCode = await child.exited;
  if (exitCode !== 0) throw new Error(`${args.join(" ")} exited with ${exitCode}`);
}

const randomBundleByteLimit = 20_000;

async function checkRandomBundle(directory: string, entry: string, target: "bun" | "node", expectedEntry: string) {
  const bundle = await Bun.build({ entrypoints: [entry], target, minify: true, metafile: true });
  const [output] = bundle.outputs;
  const metadata = bundle.metafile;
  if (!bundle.success || !output || output.size === 0 || bundle.outputs.length !== 1 || !metadata) {
    throw new Error("Expected one packed Random bundle with build metadata.", { cause: bundle.logs });
  }
  const packageImport = Object.values(metadata.inputs).flatMap(input => input.imports)
    .find(imported => imported.original === "city-library");
  if (!packageImport?.path.endsWith(`/city-library/${expectedEntry}`)) {
    throw new Error(`Expected the Random bundle to resolve city-library to ${expectedEntry}.`);
  }
  const [emitted] = Object.values(metadata.outputs);
  if (!emitted || emitted.imports.length > 0) {
    throw new Error("Expected the Random bundle to contain all of its runtime dependencies.");
  }
  const unrelatedInputs = Object.entries(emitted.inputs)
    .filter(([path, input]) =>
      input.bytesInOutput > 0 && /\/city-library\/(?:dist\/)?library\/(?:world-composition|graph|grid)\//.test(path),
    ).map(([path]) => path);
  if (unrelatedInputs.length > 0) {
    throw new Error(`Unexpected World, Graph or Grid code in Random bundle: ${unrelatedInputs.join(", ")}`);
  }
  console.log(`PACK-01 Random-only minified bundle (${target}, ${expectedEntry}): ${output.size} bytes`);
  if (output.size >= randomBundleByteLimit) {
    throw new Error(`Expected the Random-only bundle to be smaller than ${randomBundleByteLimit} bytes.`);
  }

  const bundlePath = join(directory, `random.${target}.mjs`);
  await Bun.write(bundlePath, output);
  const bundled = Bun.spawn([target, bundlePath], { cwd: directory, stdout: "pipe", stderr: "inherit" });
  const [draw, exitCode] = await Promise.all([new Response(bundled.stdout).text(), bundled.exited]);
  if (draw !== "0.6270739405881613\n" || exitCode !== 0) {
    throw new Error(`The Random-only ${target} bundle did not run the expected seeded draw.`);
  }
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
import {
  Agent, World, run, type ActivationMembersByKind, type ActivationSelector, type RandomState, type Summary, type Tick,
} from "city-library";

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
const agents: ActivationSelector<"agents"> = { kind: "agents" };
const selected: readonly ActivationMembersByKind["agents"][] = world.select(agents, () => true);
run(world, () => { resident.visits++; }, 2);
const tick: Tick = world.tick;
const summary: Summary = pkg.stats.describe([resident.visits]);
const state: RandomState = pkg.Random.create({ seed: 1 }).state;
if (selected[0] !== resident || tick.value !== 2 || summary.mean !== 2 || state.algorithm !== "mulberry32") {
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
  await checkRandomBundle(directory, entry, "bun", "index.ts");
  await checkRandomBundle(directory, entry, "node", "dist/index.js");
  console.log("Packed consumer passed in Bun and Node ESM with ambient-free TypeScript declarations.");
} finally {
  await rm(directory, { recursive: true, force: true });
}
