import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { compile, compileModule } from "svelte/compiler";
import type { Input } from "../../models/definition.ts";
import { parseParameters } from "../../models/parameters.ts";
import type { BoundEntry, ModelInstance } from "../../ui/definition.ts";

type ModelOptions = Record<string, number | boolean | string>;
interface Model {
  title: string;
  description?: string;
  create(options?: ModelOptions): ModelInstance;
  inputs: Readonly<Record<string, Input<number> | Input<boolean> | Input<string>>>;
}

export interface ModelContractResult {
  readonly slug: string;
  readonly error: string | null;
  readonly seeded?: boolean;
}

declare const self: Worker;

const maximumSeed = 0xffff_ffff;

Bun.plugin({
  name: "test-svelte-entries",
  setup(builder) {
    builder.onLoad({ filter: /\.svelte\.js$/ }, async ({ path }) => {
      const source = await readFile(path, "utf8");
      const { js } = compileModule(source, { filename: path, generate: "client" });
      return { contents: js.code, loader: "js" };
    });
    builder.onLoad({ filter: /\.svelte$/ }, async ({ path }) => {
      const source = await readFile(path, "utf8");
      const { js } = compile(source, { filename: path, generate: "client" });
      return { contents: js.code, loader: "js" };
    });
  },
});

// Keep at least one active participant and the minimum geometry required by the rule.
const compactSetups: Readonly<Record<string, ModelOptions>> = {
  "anisogamy": { worldSize: 9, maxAdultCount: 10 },
  "ants": { antCount: 3 },
  "baldwin-effect": { populationSize: 4, trialCount: 2 },
  "binomial-rabbits": { rabbitCount: 4 },
  "brians-brain": { width: 7, height: 7 },
  "ca-1d-elementary": { width: 7, height: 5 },
  "ca-continuous": { width: 7, height: 7 },
  "ca-stochastic": { width: 7, height: 7 },
  "cash-flow": { personCount: 10 },
  "consumer-choice": { consumerCount: 10, meanConnectionCount: 2 },
  "cyclic-ca": { width: 7, height: 7, radius: 1 },
  "dla": { width: 9, height: 9, maxParticleCount: 5 },
  "epidem-travel-and-control": { initialPersonCount: 50 },
  "fire": { width: 9, height: 9 },
  "fireflies": { fireflyCount: 5 },
  "flocking": { birdCount: 5 },
  "fur": { innerRadiusX: 1, innerRadiusY: 1, outerRadiusX: 2, outerRadiusY: 2 },
  "heat-diffusion": { width: 7, height: 7 },
  "hex-cell-aggregation": { width: 7, height: 7 },
  "interstitial-diffusion": { width: 7, height: 7, initialPopulatedColumnCount: 2 },
  "ising": { width: 7, height: 7 },
  "life": { width: 7, height: 7 },
  "limited-order-book": { honestTraderCount: 4, cunningTraderCount: 4 },
  "mammoths": { mammothCount: 5, humanCount: 3 },
  "mandelbrot": { agentCount: 4 },
  "membrane-formation": { waterCount: 5, lipidCount: 3 },
  "minority-game": { playerCount: 5 },
  "particle-swarm-optimization": { width: 9, height: 9, populationSize: 4 },
  "paths": { walkerCount: 3 },
  "percolation": { width: 7, height: 7 },
  "rabbits-grass-weeds": { rabbitCount: 3 },
  "rebellion": { initialCopDensity: 1, initialAgentDensity: 1, vision: 2 },
  "robby-the-robot": { populationSize: 20, generationCount: 1 },
  "sand": { width: 7, height: 7 },
  "sandpile": { width: 7, height: 7 },
  "segregation": { width: 9, height: 9 },
  "sex-ratio-equilibrium": { initialPopulationSize: 6 },
  "shepherds": { shepherdCount: 2, sheepCount: 5 },
  "simple-birth-rates": { carryingCapacity: 20 },
  "slime": { agentCount: 3 },
  "smoothlife": { width: 9, height: 9, innerRadius: 1, outerRadius: 2 },
  "solid-diffusion": { width: 7, height: 7 },
  "taxi-cabs": { taxicabCount: 3 },
  "termites": { termiteCount: 3 },
  "traffic-grid": { gridSizeX: 2, gridSizeY: 2, carCount: 3 },
  "traffic-grid-goal": { gridSizeX: 2, gridSizeY: 2, carCount: 3 },
  "turing-machine-2d": { width: 7, height: 7, headCount: 3 },
  "urban-suite-economic-disparity": { testCount: 2 },
  "urban-suite-path-dependence": { initialFirmCount: 3 },
  "urban-suite-sprawl-effect": { personCount: 3 },
  "vants": { width: 7, height: 7 },
  "virus-on-a-network": { nodeCount: 10, averageNodeDegree: 3 },
  "voting": { width: 7, height: 7 },
  "wealth-distribution": { personCount: 5 },
};

self.addEventListener("message", async ({ data }: MessageEvent<readonly string[]>) => {
  for (const slug of data) {
    try {
      const seeded = await checkModel(slug);
      self.postMessage({ slug, seeded, error: null } satisfies ModelContractResult);
    } catch (error) {
      const message = error instanceof Error ? error.stack ?? error.message : String(error);
      self.postMessage({ slug, error: message } satisfies ModelContractResult);
    }
  }
});

async function checkModel(slug: string): Promise<boolean> {
  const { model } = await import(`../../models/${slug}/model.ts`) as { model: Model };
  const { ui } = await import(`../../models/${slug}/ui.ts`) as { ui: BoundEntry };
  assert.equal(ui.title, model.title, "UI title");
  assert.equal(ui.description, model.description, "UI description");
  assert.equal(typeof ui.mount, "function", "UI entry mounts");

  const options = compactSetups[slug];
  const seed = Object.hasOwn(model.inputs, "seed") ? model.inputs.seed : undefined;
  const invalidSeed = { seed: maximumSeed + 1 };
  if (seed) {
    assert.ok(seed.kind === "number", "Numeric seed descriptor");
    const { min, max } = seed;
    assert.ok(typeof min === "number" && Number.isInteger(min) && min >= 0, "Unsigned seed minimum");
    assert.ok(typeof max === "number" && Number.isInteger(max) && max <= maximumSeed, "Unsigned seed maximum");
    assert.ok(min <= seed.default && seed.default <= max, "Seed default within its bounds");
    assert.throws(() => model.create(invalidSeed), /seed is outside its allowed range/);
  } else {
    assert.throws(() => parseParameters<object>(model.inputs, invalidSeed), /Unknown model option/);
  }

  if (options) model.create().dispose?.();
  const first = model.create(options);
  let second: ModelInstance | undefined;
  try {
    second = model.create(options);
    const snapshot = first.read();
    const before = structuredClone(snapshot);
    assert.throws(() => first.advance(-1), RangeError);
    mutateObservation(snapshot);
    assert.ok(Bun.deepEquals(first.read(), before), "Observation writes or invalid advance changed state");
    first.read();
    first.advance();
    second.advance();
    assert.ok(Bun.deepEquals(normalize(first.read()), normalize(second.read())), "One-step replay diverged after extra reads");
  } finally {
    first.dispose?.();
    second?.dispose?.();
  }
  return seed !== undefined;
}

function mutateObservation(value: unknown, visited = new WeakSet<object>()): void {
  if (value === null || typeof value !== "object" || visited.has(value)) return;
  visited.add(value);
  for (const key of Object.keys(value)) {
    const property = Object.getOwnPropertyDescriptor(value, key);
    if (!property || !("value" in property)) continue;
    if (property.value !== null && typeof property.value === "object") {
      mutateObservation(property.value, visited);
    } else if (property.writable) {
      Reflect.set(value, key, typeof property.value === "number" ? NaN : undefined);
    }
  }
  if (Object.isExtensible(value)) Object.defineProperty(value, "testProbe", { value: true, enumerable: true });
}

function normalize(value: unknown, identities = new Map<string, number>()): unknown {
  if (typeof value === "string" && /^cl_[0-9a-z]+$/.test(value)) {
    if (!identities.has(value)) identities.set(value, identities.size);
    return { identity: identities.get(value) };
  }
  if (Array.isArray(value)) return value.map(item => normalize(item, identities));
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalize(item, identities)]));
  }
  return value;
}
