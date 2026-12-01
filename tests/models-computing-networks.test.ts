import { describe, expect, test } from "bun:test";
import { create as perceptron, sign, targetAnswer as signedTarget } from "../models/artificial-neural-net-perceptron/model.ts";
import { create as multilayer, sigmoid, step } from "../models/artificial-neural-net-multilayer/model.ts";
import { create as dining } from "../models/dining-philosophers/model.ts";
import { create as pagerank } from "../models/pagerank/model.ts";
import { create as genetic, hammingDistance, calculateFitness } from "../models/simple-genetic-algorithm/model.ts";
import { create as annealing } from "../models/simulated-annealing/model.ts";
import { create as clustering } from "../models/k-means-clustering/model.ts";
import { create as swarm } from "../models/particle-swarm-optimization/model.ts";
import { create as robby, robbyState, actionNumber, actionSymbol, chromosomeDistance } from "../models/robby-the-robot/model.ts";
import { create as factory } from "../models/robotic-factory/model.ts";
import { create as createVirus } from "../models/virus-on-a-network/model.ts";
import { create as createDiffusion } from "../models/diffusion-on-a-directed-network/model.ts";

describe("neural source equations and action boundaries", () => {
  test("strict signed threshold, all truth functions and single-example update", () => {
    expect(sign(0)).toBe(-1);
    expect(sign(0.01)).toBe(1);
    expect(
      ["or", "xor", "and", "nor", "nand"].map((f) =>
        signedTarget(f as Parameters<typeof signedTarget>[0], 1, 1),
      ),
    ).toEqual([1, -1, 1, -1, -1]);
    const p = perceptron({ learningRate: 0.5, targetFunction: "or" });
    p.setScenario({ weights: [0, 0, 0], inputs: [1, -1] });
    p.trainExample(1, -1);
    expect(p.read().weights).toEqual([1, 1, -1]);
    expect(p.read().epochError).toBe(4);
    expect(p.read().activations[3]).toBe(-1);
    expect(p.read().tick).toBe(0);
    const weights = p.read().weights;
    p.test(-1, -1);
    expect(p.read().weights).toEqual(weights);
    expect(p.read().tick).toBe(0);
  });
  test("zero second weight has explicit vertical or degenerate geometry", () => {
    const p = perceptron();
    p.setScenario({ weights: [2, 1, 0], inputs: [1, 1] });
    expect(p.read().boundary).toEqual({
      kind: "vertical",
      points: [
        { x: -2, y: -2 },
        { x: -2, y: 2 },
      ],
    });
    p.setScenario({ weights: [0, 0, 0], inputs: [-1, -1] });
    expect(p.read().boundary.kind).toBe("degenerate");
  });
  test("multilayer hidden deltas use old outgoing weights before all updates", () => {
    const n = multilayer({ targetFunction: "xor", learningRate: 0.5 });
    const w = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
    n.setScenario({ weights: w, inputs: [1, 0] });
    const h1 = 1 / (1 + Math.exp(-0.5)),
      h2 = 1 / (1 + Math.exp(-0.7)),
      out = 1 / (1 + Math.exp(-(0.3 + 0.8 * h1 + 0.9 * h2)));
    const eo = out * (1 - out) * (1 - out),
      e1 = h1 * (1 - h1) * 0.8 * eo,
      e2 = h2 * (1 - h2) * 0.9 * eo;
    n.trainExample(1, 0);
    const s = n.read();
    expect(s.activations.slice(3)).toEqual([h1, h2, out]);
    [e1, e2, eo].forEach((e, i) => expect(s.errors[i + 3]).toBeCloseTo(e, 14));
    const expected = [
      0.1 + 0.5 * e1,
      0.2 + 0.5 * e2,
      0.3 + 0.5 * eo,
      0.4 + 0.5 * e1,
      0.5 + 0.5 * e2,
      0.6,
      0.7,
      0.8 + 0.5 * eo * h1,
      0.9 + 0.5 * eo * h2,
    ];
    expected.forEach((e, i) => expect(s.weights[i]).toBeCloseTo(e, 14));
    expect(s.epochError).toBeCloseTo((1 - out) ** 2, 14);
    expect(s.tick).toBe(0);
    expect(sigmoid(0)).toBe(0.5);
    expect(step(0.5)).toBe(0);
    expect(step(0.500001)).toBe(1);
  });
  test("invalid neural interventions are atomic and observed weights are frozen", () => {
    const p = perceptron();
    const before = p.read();
    expect(() =>
      p.setScenario({ weights: [1, 2, NaN], inputs: [1, 1] }),
    ).toThrow();
    expect(p.read()).toEqual(before);
    expect(() =>
      p.setScenario({ weights: Array(3), inputs: [1, 1] }),
    ).toThrow();
    expect(p.read()).toEqual(before);
    expect(() => p.setParameters({ learningRate: 2 })).toThrow();
    expect(p.read()).toEqual(before);
    expect(() => p.test(0, 1)).toThrow();
    expect(p.read()).toEqual(before);
    expect(Object.isFrozen(before.weights)).toBe(true);
    const n = multilayer();
    const s = n.read();
    expect(() =>
      n.setScenario({ weights: Array(9).fill(0), inputs: [-1, 0] }),
    ).toThrow();
    expect(n.read()).toEqual(s);
  });
});

describe("philosopher asynchronous resource protocol", () => {
  test("native deadlock continues ticking without hidden reset or repair", () => {
    const d = dining({ philosopherCount: 3 });
    d.setScenario({
      states: ["hungry", "hungry", "hungry"],
      owners: [0, 1, 2],
      marked: [true, false, false],
    });
    d.advance(100);
    expect(d.read().tick).toBe(100);
    expect(d.read().hungryPhilosopherCount).toBe(3);
    expect(d.read().eatingPhilosopherCount).toBe(0);
    expect(d.read().forks.map((f) => f.owner)).toEqual([0, 1, 2]);
    d.setParameters({ cooperation: true });
    d.advance(10);
    expect(d.read().hungryPhilosopherCount).toBe(3); // toggling does not release held resources.
  });
  test("one marked fork and adjacent exclusive ownership across cooperative activation", () => {
    const d = dining({ philosopherCount: 5, cooperation: true, seed: 18 });
    let previous = d.read().philosophers.map((p) => p.mealCount);
    for (let i = 0; i < 500; i++) {
      d.advance();
      const s = d.read();
      expect(s.thinkingPhilosopherCount + s.hungryPhilosopherCount + s.eatingPhilosopherCount).toBe(5);
      expect(s.forks.filter((f) => f.marked)).toHaveLength(1);
      for (const f of s.forks)
        if (f.owner !== null) expect([f.id, (f.id + 1) % 5]).toContain(f.owner);
      for (const p of s.philosophers) {
        expect(p.mealCount).toBeGreaterThanOrEqual(previous[p.id]!);
        if (p.state === "eating") {
          expect(s.forks[p.id]!.owner).toBe(p.id);
          expect(s.forks[(p.id + 4) % 5]!.owner).toBe(p.id);
        }
      }
      previous = s.philosophers.map((p) => p.mealCount);
    }
  });
  test("invalid fork ownership and population changes leave state untouched", () => {
    const d = dining({ philosopherCount: 3 }),
      before = d.read();
    expect(() =>
      d.setScenario({
        states: ["thinking", "thinking", "thinking"],
        owners: [2, null, null],
        marked: [true, false, false],
      }),
    ).toThrow();
    expect(d.read()).toEqual(before);
    expect(() => d.activate(3)).toThrow();
    expect(d.read()).toEqual(before);
    expect(() => d.setParameters({ philosopherCount: 5 } as never)).toThrow();
    expect(d.read()).toEqual(before);
  });
});

describe("PageRank canonical directed networks", () => {
  test("native network sizes and directed adjacencies", () => {
    const a = pagerank().read();
    expect(a.parameters.calculationMethod).toBe("random-surfer");
    expect(a.pages).toHaveLength(11);
    expect(a.edges).toHaveLength(17);
    expect(a.surfers).toHaveLength(0);
    expect(a.totalRank).toBeCloseTo(1, 14);
    expect(a.edges.filter((e) => e.to === 0).map((e) => e.from)).toEqual([3]);
    expect(a.edges.filter((e) => e.from === 0)).toHaveLength(0);
    const b = pagerank({ networkChoice: "example-2" }).read();
    expect(b.pages.map((p) => p.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(b.edges).toHaveLength(18);
    const c = pagerank({ networkChoice: "preferential-attachment" }).read();
    expect(c.pages).toHaveLength(100);
    expect(c.edges).toHaveLength(196);
    expect(
      new Set(
        c.edges.map((e) => [e.from, e.to].sort((x, y) => x - y).join("-")),
      ).size,
    ).toBe(196);
  });
  test("synchronous old ranks and damping preserve rank mass including isolated pages", () => {
    const p = pagerank({ calculationMethod: "diffusion", dampingFactor: 1 });
    p.setScenario({
      pages: [
        { id: 0, rank: 1 },
        { id: 1, rank: 0 },
        { id: 2, rank: 0 },
      ],
      edges: [
        { from: 0, to: 1 },
        { from: 1, to: 2 },
      ],
    });
    p.advance();
    expect(p.read().pages.map((p) => p.rank)).toEqual([0, 1, 0]);
    p.advance();
    expect(p.read().pages.map((p) => p.rank)).toEqual([0, 0, 1]);
    p.advance();
    for (const page of p.read().pages) expect(page.rank).toBeCloseTo(1 / 3, 14);
    p.setParameters({ dampingFactor: 0 });
    p.advance();
    for (const page of p.read().pages) expect(page.rank).toBeCloseTo(1 / 3, 14);
    expect(p.read().totalRank).toBeCloseTo(1, 14);
  });
  test("surfers increment OLD page visits and method changes keep cumulative visits", () => {
    const p = pagerank({ dampingFactor: 1, surferCount: 1 });
    p.setScenario({
      pages: [
        { id: 0, rank: 0.5 },
        { id: 1, rank: 0.5 },
      ],
      edges: [
        { from: 0, to: 1 },
        { from: 1, to: 0 },
      ],
      surfers: [{ currentPage: 0 }],
    });
    p.advance();
    expect(p.read().pages.map((p) => p.visitCount)).toEqual([1, 0]);
    expect(p.read().surfers[0]!.currentPage).toBe(1);
    expect(p.read().pages.map((p) => p.rank)).toEqual([1, 0]);
    p.advance();
    expect(p.read().pages.map((p) => p.visitCount)).toEqual([1, 1]);
    p.setParameters({ calculationMethod: "diffusion" });
    p.advance();
    expect(p.read().surfers).toHaveLength(0);
    expect(p.read().pages.map((p) => p.visitCount)).toEqual([1, 1]);
    p.setParameters({ calculationMethod: "random-surfer", surferCount: 5 });
    p.advance();
    expect(p.read().pages.reduce((s, p) => s + p.visitCount, 0)).toBe(7);
  });
  test("invalid network fixtures do not mutate live graph or random state", () => {
    const p = pagerank(),
      before = p.read();
    expect(() =>
      p.setScenario({
        pages: [{ id: 1, rank: 1 }],
        edges: [{ from: 1, to: 2 }],
      }),
    ).toThrow();
    expect(p.read()).toEqual(before);
    expect(() =>
      p.setScenario({ pages: [{ id: 1, rank: 0 }], edges: [] }),
    ).toThrow();
    expect(p.read()).toEqual(before);
    expect(() =>
      p.setParameters({ networkChoice: "example-2" } as never),
    ).toThrow();
    expect(p.read()).toEqual(before);
  });
});

describe("binary-genotype scientific helpers and reproduction", () => {
  test("five pinned Hamming cases and strict invalid array contract", () => {
    expect(hammingDistance([0, 1], [0, 1])).toBe(0);
    expect(hammingDistance([0, 1], [1, 0])).toBe(1);
    expect(hammingDistance([0, 0, 1, 1], [0, 1, 0, 1])).toBe(0.5);
    expect(hammingDistance([0], [1])).toBe(1);
    expect(hammingDistance([0, 1, 0], [0, 1, 1])).toBe(1 / 3);
    for (const [a, b] of [
      [[], []],
      [[0], [0, 1]],
      [
        [0, 2],
        [0, 1],
      ],
      [
        [0, NaN],
        [0, 1],
      ],
      [
        [0, Infinity],
        [0, 1],
      ],
      [Array(2), [0, 1]],
      [[0, 1], Array(2)],
    ] as [number[], number[]][]) {
      const beforeA = [...a],
        beforeB = [...b];
      expect(() => hammingDistance(a, b)).toThrow();
      expect([...a]).toEqual(beforeA);
      expect([...b]).toEqual(beforeB);
    }
    expect(() => hammingDistance("01" as never, [0, 1])).toThrow();
    expect(() => hammingDistance(new Set([0, 1]) as never, [0, 1])).toThrow();
  });
  test("source normalized diversity reaches one and no-variation reproduction preserves zeroes", () => {
    const g = genetic({
      width: 4,
      populationSize: 5,
      crossoverRate: 100,
      mutationRate: 0,
    });
    g.setScenario({
      genomes: [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [1, 1, 1, 1],
      ],
    });
    expect(g.diversity()).toBe(1);
    g.setScenario({ genomes: Array.from({ length: 5 }, () => [0, 0, 0, 0]) });
    g.advance(5);
    expect(g.read().tick).toBe(5);
    expect(g.read().population).toHaveLength(5);
    expect(g.read().population.every((p) => p.fitness === 0)).toBe(true);
    g.setParameters({ populationSize: 10, crossoverRate: 0 });
    g.advance();
    expect(g.read().population).toHaveLength(10);
  });
  test("single-point crossover excludes endpoints and preserves combined bit counts", () => {
    const g = genetic({ width: 4 });
    for (let i = 0; i < 20; i++) {
      const [a, b] = g.crossover([0, 0, 0, 0], [1, 1, 1, 1]);
      expect(a).toHaveLength(4);
      expect(b).toHaveLength(4);
      expect(a[0]).toBe(0);
      expect(a[3]).toBe(1);
      expect(b[0]).toBe(1);
      expect(b[3]).toBe(0);
      expect(calculateFitness(a) + calculateFitness(b)).toBe(4);
    }
  });
  test("all-ones preflight cannot advance time and invalid genomes are atomic", () => {
    const g = genetic({ width: 4, populationSize: 5 });
    g.setScenario({ genomes: Array.from({ length: 5 }, () => [1, 1, 1, 1]) });
    const before = g.read();
    g.advance(20);
    expect(g.read()).toEqual(before);
    expect(() =>
      g.setScenario({
        genomes: [
          [0, 0, 0, 0],
          [0, 0, 2, 0],
          [0, 0, 0, 0],
        ],
      }),
    ).toThrow();
    expect(g.read()).toEqual(before);
    expect(() => g.setParameters({ width: 5 } as never)).toThrow();
    expect(g.read()).toEqual(before);
  });
});

describe("Simulated Annealing native rules", () => {
  test("zero-temperature swaps and invalid changes retain brightness", () => {
    const a = annealing({ width: 4, height: 4 });
    a.setScenario({ brightness: Array(16).fill(0), temperature: 0 });
    expect(a.attemptSwap(0, 0, 1, 0)).toBe(false);
    const same = a.read();
    expect(() => a.setScenario({ brightness: [1] })).toThrow();
    expect(a.read()).toEqual(same);
    expect(() => a.setParameters({ width: 6 })).toThrow();
    expect(a.read()).toEqual(same);
    const striped = Array.from({ length: 16 }, (_, i) => i % 2);
    a.setScenario({ brightness: striped, temperature: 0 });
    a.setParameters({ acceptEqualChanges: true });
    const before = a.read();
    expect(a.attemptSwap(0, 0, 1, 0)).toBe(false);
    expect(a.read().brightness).toEqual(before.brightness);
  });
});
describe("K-Means native source contract", () => {
  test("assign/update non-ticking, empty clusters retained and strict threshold", () => {
    const k = clustering({
      clusterCount: 2,
      centroidCount: 2,
      dataPointCount: 10,
    });
    k.setScenario({
      points: [
        { x: 0, y: 0 },
        { x: 0.2, y: 0 },
      ],
      centroids: [
        { x: 0, y: 0 },
        { x: 20, y: 20 },
      ],
    });
    k.advance();
    expect(k.read().centroids[0]!.x).toBe(0.1);
    expect(k.read().anyCentroidsMoved).toBe(false);
    expect(k.read().centroids[1]!.x).toBe(20);
    k.advance(100);
    expect(k.read().tick).toBe(1);
    k.resetCentroids();
    expect(k.read().tick).toBe(0);
    expect(k.read().anyCentroidsMoved).toBe(true);
    expect(k.read().points.every((p) => p.cluster === null)).toBe(true);
  });
});
describe("PSO actual landscape and update phases", () => {
  test("velocity axis clipping and wrapped motion; arriving optimum noticed NEXT go", () => {
    const p = swarm({
      width: 5,
      height: 5,
      populationSize: 1,
      landscapeSmoothness: 0,
      particleInertia: 1,
      particleSpeedLimit: 1,
    });
    const landscape = Array(25).fill(0);
    landscape[13] = 1;
    p.setScenario({ landscape, particles: [{ x: 0, y: 0, vx: 5, vy: 0 }] });
    p.advance();
    expect(p.read().particles[0]!.x).toBe(1);
    expect(p.read().particles[0]!.vx).toBe(1);
    expect(p.read().globalBestValue).toBe(0);
    expect(p.read().tick).toBe(1);
    p.advance();
    expect(p.read().globalBestValue).toBe(1);
    expect(p.read().tick).toBe(1);
  });
  test("inertia0 and attraction0 yields no movement; scenario invalid is atomic", () => {
    const p = swarm({
      width: 5,
      height: 5,
      populationSize: 1,
      landscapeSmoothness: 0,
      particleInertia: 0,
      attractionToPersonalBest: 0,
      attractionToGlobalBest: 0,
    });
    const landscape = Array(25).fill(0);
    landscape[24] = 1;
    p.setScenario({ landscape, particles: [{ x: 0, y: 0, vx: 5, vy: -4 }] });
    p.advance();
    expect(p.read().particles[0]!.x).toBe(0);
    expect(p.read().particles[0]!.y).toBe(0);
    const s = p.read();
    expect(() =>
      p.setScenario({
        landscape: Array(25).fill(0),
        particles: [{ x: 0, y: 0, vx: 0, vy: 0 }],
      }),
    ).toThrow();
    expect(p.read()).toEqual(s);
    expect(p.read()).toEqual(s);
  });
});
describe("Robby full native fitness and intervention actions", () => {
  test("ternary sensor weights, action map and source273 display normalization", () => {
    expect(robbyState(2, 2, 2, 2, 1)).toBe(241);
    expect(robbyState(1, 0, 2, 2, 0)).toBe(105);
    expect(actionNumber("pick-up-can")).toBe(7);
    expect(actionSymbol("move-west")).toBe("\u2190");
    expect(
      chromosomeDistance([243, 0, 0, 0, 0, 0, 0], [243, 0, 0, 0, 0, 0, 0]),
    ).toBe(0);
    expect(
      chromosomeDistance([243, 0, 0, 0, 0, 0, 0], [0, 243, 0, 0, 0, 0, 0]),
    ).toBe(9);
  });
  test("native gen0display guard, explicit trial fixture, wall/can actions, non-ticking trial", () => {
    const r = robby({ populationSize: 20 });
    r.showEnvironment();
    expect(r.read().visuals).toBe(false);
    r.setTrial({
      strategy: Array(243).fill("move-south"),
      cans: [],
      x: 0,
      y: 0,
    });
    expect(r.state()).toBe(24);
    r.trialStep();
    expect(r.read().robot!.score).toBe(-5);
    expect(r.read().tick).toBe(0);
    const s = r.read();
    expect(() => r.setTrial({ strategy: [], cans: [], x: 0, y: 0 })).toThrow();
    expect(r.read()).toEqual(s);
    r.setTrial({
      strategy: Array(243).fill("pick-up-can"),
      cans: [{ x: 0, y: 0 }],
      x: 0,
      y: 0,
    });
    r.trialStep();
    expect(r.read().robot!.score).toBe(10);
    r.trialStep();
    expect(r.read().robot!.score).toBe(9);
    r.showStrategies();
    expect(r.read().robot).toBe(null);
  });
});
describe("Robotic Factory canonical source quirks", () => {
  test("finisher queued>1 startup and four/seven countdown; finish called publicly has no tick", () => {
    const f = factory({ robotCount: 3 });
    const fin = f
      .read()
      .machines.find((m) => m.kind === "finisher" && m.deluxeLevel === 1)!;
    f.setScenario({ machines: [{ ...fin, queuedSupply: 1, supply: 0 }] });
    f.finish();
    expect(f.read().machines.find((m) => m.id === fin.id)!.buildCounter).toBe(
      0,
    );
    f.setScenario({ machines: [{ ...fin, queuedSupply: 2, supply: 0 }] });
    f.finish();
    expect(f.read().machines.find((m) => m.id === fin.id)!.buildCounter).toBe(
      3,
    );
    f.finish();
    f.finish();
    f.finish();
    const result = f.read().machines.find((m) => m.id === fin.id)!;
    expect(result.product).toBe(1);
    expect(result.queuedSupply).toBe(1);
    expect(result.processingOrder).toBe(false);
    expect(f.read().tick).toBe(0);
  });
});

test("directed transport splits old value once, retains sinks and conserves quantity", () => {
  const model = createDiffusion({ gridSize: 3, diffusionRate: 50 });
  model.setValues([8, 0, 0, 0, 0, 0, 0, 0, 0]);
  model.setActiveEdges([{ from: 0, to: 1 }, { from: 0, to: 3 }]);
  const random = model.read().randomState;
  model.advance();
  expect(model.read().nodes.map(node => node.value)).toEqual([4, 2, 0, 2, 0, 0, 0, 0, 0]);
  expect(model.read().edges.filter(edge => edge.active).map(edge => edge.currentFlow)).toEqual([2, 2]);
  model.advance();
  expect(model.read().nodes.map(node => node.value)).toEqual([2, 3, 0, 3, 0, 0, 0, 0, 0]);
  expect(model.read().totalValue).toBe(8);
  expect(model.read().randomState).toEqual(random);
  const normal = createDiffusion();
  normal.advance(100);
  expect(Math.abs(normal.read().totalValue - 81)).toBeLessThan(1e-10);
  expect(normal.read().histogram.counts.reduce((a, b) => a + b, 0)).toBe(81);
});

test("converging contacts accumulate from the old values before forwarding", () => {
  const model = createDiffusion({ gridSize: 3, diffusionRate: 50 });
  model.setValues([8, 0, 4, 0, 0, 0, 0, 0, 0]);
  model.setActiveEdges([{ from: 0, to: 1 }, { from: 2, to: 1 }, { from: 1, to: 4 }]);
  model.advance();
  expect(model.read().nodes.map(node => node.value)).toEqual([4, 6, 2, 0, 0, 0, 0, 0, 0]);
  model.advance();
  expect(model.read().nodes.map(node => node.value)).toEqual([2, 6, 1, 0, 3, 0, 0, 0, 0]);
});

test("rewire retains edge identity, inactive flow and stale reporters until the next go", () => {
  const model = createDiffusion({ gridSize: 3, diffusionRate: 50, seed: 1 });
  model.setValues([8, 0, 0, 0, 0, 0, 0, 0, 0]);
  model.setActiveEdges([{ from: 0, to: 1 }]);
  model.advance();
  const before = model.read();
  expect(before.maxFlow).toBe(4);
  expect(before.meanFlow).toBe(4);
  model.rewire();
  const switched = model.read();
  expect(switched.edges.find(edge => edge.fromIndex === 0 && edge.toIndex === 1)?.active).toBe(false);
  expect(switched.edges.map(edge => [edge.id, edge.currentFlow])).toEqual(before.edges.map(edge => [edge.id, edge.currentFlow]));
  expect(switched.maxFlow).toBe(4);
  expect(switched.meanFlow).toBe(4);
  expect(switched.tick).toBe(before.tick);
  expect(switched.history).toEqual(before.history);
  model.advance();
  expect(model.read().edges.find(edge => edge.fromIndex === 0 && edge.toIndex === 1)?.currentFlow).toBe(4);
  expect(model.read().maxFlow).toBe(0);
  expect(model.read().meanFlow).toBe(0);
  // Fixed Mulberry fixture confirms that the just-deactivated edge is eligible.
  const noOp = createDiffusion({ gridSize: 3, seed: 71 });
  noOp.setActiveEdges([{ from: 0, to: 1 }]);
  const state = noOp.read();
  noOp.rewire();
  expect(noOp.read().edges).toEqual(state.edges);
  expect(noOp.read().randomState).not.toEqual(state.randomState);
});

test("no-active and zero-total diffusion keep finite observations and successful clocks", () => {
  const model = createDiffusion({ gridSize: 3, diffusionRate: 0 });
  model.setActiveEdges([]);
  model.setValues(Array<number>(9).fill(0));
  const before = model.read();
  model.rewire();
  expect(model.read()).toEqual(before);
  model.advance(4);
  expect(model.read().tick).toBe(4);
  expect(model.read().done).toBe(false);
  expect(model.read().totalValue).toBe(0);
  expect(model.read().histogram.counts.reduce((a, b) => a + b, 0)).toBe(9);
  expect(model.read().randomState).toEqual(before.randomState);
});

test("Virus allows newly infected nodes to recover in the same completed tick", () => {
  // This target-seed fixture is not a cross-engine seed assertion.
  const model = createVirus({ seed: 15, nodeCount: 10, averageNodeDegree: 1, initialOutbreakSize: 1, spreadChance: 10, recoveryChance: 10, resistanceChance: 100 });
  model.setConnections([{ from: 0, to: 1 }]);
  model.setStates(Array.from({ length: 10 }, (_, index) => ({ status: index === 0 ? "infected" : index === 1 ? "susceptible" : "resistant", checkTimer: 0 })));
  model.advance();
  expect(model.read().tick).toBe(1);
  expect(model.read().nodes[0]!.status).toBe("infected");
  expect(model.read().nodes[1]!.status).toBe("resistant");
  expect(model.read().counts).toEqual({ susceptibleNodeCount: 0, infectedNodeCount: 1, resistantNodeCount: 9 });
});

test("Virus freezes spread senders and quantizes fractional recovery with integer draws", () => {
  const chain = createVirus({ seed: 15, nodeCount: 10, averageNodeDegree: 1, initialOutbreakSize: 1, spreadChance: 10, recoveryChance: 0 });
  chain.setConnections([{ from: 0, to: 1 }, { from: 1, to: 2 }]);
  chain.setStates(Array.from({ length: 10 }, (_, index) => ({ status: index === 0 ? "infected" : index <= 2 ? "susceptible" : "resistant", checkTimer: 0 })));
  chain.advance();
  expect(chain.read().nodes[1]!.status).toBe("infected");
  expect(chain.read().nodes[2]!.status).toBe("susceptible");
  const fractional = createVirus({ nodeCount: 10, averageNodeDegree: 1, initialOutbreakSize: 1, spreadChance: 0, recoveryChance: 0.1, resistanceChance: 100 });
  const integer = createVirus({ nodeCount: 10, averageNodeDegree: 1, initialOutbreakSize: 1, spreadChance: 0, recoveryChance: 1, resistanceChance: 100 });
  for (const model of [fractional, integer]) {
    model.setConnections([]);
    model.setStates(Array.from({ length: 10 }, () => ({ status: "infected", checkTimer: 0 })));
    model.advance(100);
  }
  expect(fractional.read().nodes.map(node => [node.status, node.checkTimer])).toEqual(integer.read().nodes.map(node => [node.status, node.checkTimer]));
  expect(fractional.read().randomState).toEqual(integer.read().randomState);
  expect(fractional.read().counts.resistantNodeCount).toBeGreaterThan(0);
});

test("Virus extinction is preflight-only; rule changes preserve timers and permanent resistance", () => {
  const model = createVirus({ nodeCount: 10, averageNodeDegree: 1, initialOutbreakSize: 1, checkFrequency: 20, spreadChance: 10, recoveryChance: 0 });
  model.setConnections([{ from: 0, to: 1 }]);
  model.setStates(Array.from({ length: 10 }, (_, index) => ({ status: index === 0 ? "infected" : "resistant", checkTimer: 19 })));
  model.setRules({ checkFrequency: 2 });
  expect(model.read().nodes.every(node => node.checkTimer === 19)).toBe(true);
  const identity = model.read().nodes.map(node => node.id);
  model.advance(5);
  expect(model.read().counts.resistantNodeCount).toBe(9);
  expect(model.read().nodes.map(node => node.id)).toEqual(identity);
  expect(model.read().counts.infectedNodeCount).toBe(1);
  model.setStates(Array.from({ length: 10 }, () => ({ status: "resistant", checkTimer: 19 })));
  const stopped = model.read();
  model.advance(10);
  expect(model.read()).toEqual(stopped);
});

test("network fixtures reject sparse/accessor/malformed data before any mutation or RNG draw", () => {
  const virus = createVirus({ nodeCount: 10, averageNodeDegree: 1, initialOutbreakSize: 1 });
  const original = virus.read();
  expect(() => virus.setStates(Array(10))).toThrow();
  const states = Array.from({ length: 10 }, () => ({ status: "infected" as const, checkTimer: 0 }));
  Object.defineProperty(states[9], "status", { get() { throw new Error("must not invoke accessor"); } });
  expect(() => virus.setStates(states)).toThrow(TypeError);
  expect(() => virus.setConnections([{ from: 0, to: 1 }, { from: 1, to: 0 }])).toThrow();
  expect(() => virus.setRules({ recoveryChance: 0.15 })).toThrow();
  expect(() => createVirus({ nodeCount: 10, averageNodeDegree: 10 })).toThrow();
  expect(() => createVirus({ nodeCount: 10, initialOutbreakSize: 11 })).toThrow();
  expect(virus.read()).toEqual(original);
  const diffusion = createDiffusion({ gridSize: 3 });
  const before = diffusion.read();
  expect(() => diffusion.setValues(Array(9))).toThrow();
  expect(() => diffusion.setValues([Number.MAX_VALUE, Number.MAX_VALUE, 0, 0, 0, 0, 0, 0, 0])).toThrow();
  expect(() => diffusion.setActiveEdges([{ from: 0, to: 1 }, { from: 0, to: 4 }])).toThrow();
  expect(() => diffusion.setRules({ diffusionRate: NaN })).toThrow();
  expect(diffusion.read()).toEqual(before);
  expect(Object.isFrozen(before.nodes)).toBe(true);
  expect(Object.isFrozen(before.edges[0])).toBe(true);
});
