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
  const bundle = await Bun.build({ entrypoints: [entry], target, format: "esm", minify: true, metafile: true });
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
  const unrelatedInputs = Object.entries(emitted.inputs).flatMap(([path, input]) => {
    const libraryPath = path.match(/\/city-library\/(?:dist\/)?library\/(.*)$/)?.[1];
    if (!libraryPath || input.bytesInOutput === 0) return [];
    const allowed = /^(?:random\/|world-composition\/(?:random|lifecycle)\.[jt]s$)/.test(libraryPath);
    return allowed ? [] : [path];
  });
  if (unrelatedInputs.length > 0) {
    throw new Error(`Unexpected library code in Random bundle: ${unrelatedInputs.join(", ")}`);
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
  Agent, Graph, World, geometry, run, type ActivationMembersByKind, type ActivationSelector,
  type RandomState, type Summary, type Tick,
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
const random = pkg.Random.create({ seed: 1 });
const copy = random.copy();
const state: RandomState = copy.state;
if (World.create({ random: copy }).random !== copy || copy.number() !== random.number()) {
  throw Error("Packed Random copy lost its canonical identity or continuation");
}
let rejectedRandomLookalike = false;
try {
  World.create({ random: { ...copy } as never });
} catch (error) {
  if (!(error instanceof TypeError)) throw error;
  rejectedRandomLookalike = true;
}
if (!rejectedRandomLookalike) throw Error("Packed World accepted a noncanonical Random");
const owner: World | undefined = resident.world;
if (owner !== world) throw Error("Packed Agent lost its World owner");
if (selected[0] !== resident || tick.value !== 2 || summary.mean !== 2 || state.algorithm !== "mulberry32") {
  throw Error("Packed public workflow failed");
}
const network = Graph.create<{ x: number; y: number }>();
const depot = network.nodes.add({ x: 2, y: 0 });
const school = network.nodes.add({ x: -2, y: 0 });
const service = network.edges.add({ from: depot, to: school, directed: true });
const discovery = network.traverse({ from: depot })[1];
const spatialOptions = { space: { x: 5, y: 5, boundary: "wrap" } } as const;
if (discovery?.edge !== service || network.reachable({ from: depot })[0] !== school ||
    geometry.displacement(depot, school, spatialOptions).x !== 1 || geometry.bearing(depot, school, spatialOptions)?.heading !== 90) {
  throw Error("Packed graph and geometry queries failed");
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
