import { describe, expect, test } from "bun:test";
import { create as perceptron } from "../../models/artificial-neural-net-perceptron/model.ts";
import { create as multilayer } from "../../models/artificial-neural-net-multilayer/model.ts";
import { create as dining } from "../../models/dining-philosophers/model.ts";
import { create as annealing, fieldEnergy } from "../../models/simulated-annealing/model.ts";
import { create as clustering } from "../../models/k-means-clustering/model.ts";
import { create as factory } from "../../models/robotic-factory/model.ts";

describe("neural source equations and action boundaries", () => {
  test("zero learning rate retains weights through real epochs and errors remain defined", () => {
    for (const make of [perceptron, multilayer]) {
      const m = make({ seed: 51, learningRate: 0, examplesPerEpoch: 13 });
      const before = m.read().weights;
      m.advance(4);
      expect(m.read().weights).toEqual(before);
      expect(m.read().tick).toBe(4);
      expect(m.read().history).toHaveLength(4);
      expect(Number.isFinite(m.read().epochError)).toBe(true);
    }
  });
});

describe("philosopher asynchronous resource protocol", () => {
  test("defaults, hungry barrier and later consumption", () => {
    const d = dining();
    expect(d.read().philosophers).toHaveLength(20);
    expect(d.read().forks.filter((f) => f.marked)).toHaveLength(1);
    expect(d.read().thinkingPhilosopherCount).toBe(20);
    d.setParameters({ hungryChance: 1, fullChance: 1 });
    d.activate(0);
    expect(d.read().philosophers[0]!.state).toBe("hungry");
    d.activate(0);
    expect(d.read().philosophers[0]!.state).toBe("eating");
    expect(d.read().philosophers[0]!.mealCount).toBe(0);
    d.activate(0);
    expect(d.read().philosophers[0]!.mealCount).toBe(1);
    expect(d.read().philosophers[0]!.state).toBe("thinking");
    expect(d.read().tick).toBe(3);
  });
});

describe("isolated replay and bounded observations", () => {
  test("long-running history is bounded while scientific tick keeps advancing", () => {
    const d = dining({ philosopherCount: 3, hungryChance: 0 });
    d.advance(1010);
    expect(d.read().history).toHaveLength(1001);
    expect(d.read().history[0]!.tick).toBe(10);
    expect(d.read().tick).toBe(1010);
  });
});

describe("Simulated Annealing native rules", () => {
  test("native450bright patches, directed anisotropic energy and exact1000 attempts", () => {
    const a = annealing();
    expect(a.read().brightness.filter((x) => x === 1)).toHaveLength(450);
    expect(a.read().tick).toBe(0);
    expect(fieldEnergy(0, 0, 0, 0, 0)).toBe(2);
    expect(fieldEnergy(0, 1, 1, 0, 0)).toBe(4);
    expect(fieldEnergy(0, 0, 0, 1, 1)).toBe(0);
    a.advance(3);
    expect(a.read().attemptCount).toBe(3000);
    expect(a.read().temperature).toBeCloseTo(0.99 ** 3, 14);
    expect(a.read().brightness.reduce((x, y) => x + y, 0)).toBe(450);
  });
  test("target seeded replay and no-temperature automatic stop", () => {
    const a = annealing({ width: 6, height: 6, seed: 29, coolingRate: 50 }),
      b = annealing({ width: 6, height: 6, seed: 29, coolingRate: 50 });
    a.advance(15);
    b.advance(15);
    expect(a.read().brightness).toEqual(b.read().brightness);
    expect(a.read().randomState).toEqual(b.read().randomState);
    expect(a.read().tick).toBe(15);
  });
});
describe("K-Means native source contract", () => {
  test("native per-cluster rounded default140points and seven centroids", () => {
    const k = clustering();
    expect(k.read().points).toHaveLength(140);
    expect(k.read().centroids).toHaveLength(7);
    expect(k.read().points.every((p) => p.cluster === null)).toBe(true);
    expect(k.read().tick).toBe(0);
  });
  test("rejected scenario is atomic and observations preserve stream", () => {
    const k = clustering({ seed: 9 });
    const s = k.read();
    expect(() =>
      k.setScenario({
        points: [{ x: Infinity, y: 0 }],
        centroids: [{ x: 0, y: 0 }],
      }),
    ).toThrow();
    expect(k.read()).toEqual(s);
    k.read().points[0]!.x = 1000;
    expect(k.read()).toEqual(s);
    k.setParameters({ centroidCount: 3 });
    expect(k.read().centroids).toHaveLength(7);
    k.resetCentroids();
    expect(k.read().centroids).toHaveLength(3);
  });
});
describe("Robotic Factory canonical source quirks", () => {
  test("nine machines, default robots5energy350dock10 and first old-heading motion", () => {
    const f = factory();
    const s = f.read();
    expect(s.machines).toHaveLength(9);
    expect(s.robots).toHaveLength(5);
    expect(s.robots.every((r) => r.energy === 350)).toBe(true);
    expect(s.newSheetCount).toBe(10);
    expect(s.readyProductCount).toBe(0);
    expect(s.tick).toBe(0);
    const r = s.robots[0]!,
      d = s.machines.find((m) => m.kind === "loading-dock")!;
    f.setScenario({
      robots: [
        {
          ...r,
          x: 0,
          y: 0,
          heading: 0,
          energy: 100,
          product: 1,
          destination: d.id,
        },
      ],
    });
    f.advance();
    const now = f.read().robots[0]!;
    expect(now.y).toBeCloseTo(1, 12);
    expect(now.x).toBeCloseTo(0, 12);
    expect(now.energy).toBe(98);
  });
  test("invalid destination errors retain partial state and do not tick", () => {
    const f = factory({ robotCount: 3 });
    const s = f.read(),
      r = s.robots[0]!,
      c = s.machines.find((m) => m.kind === "cutter")!;
    f.setScenario({
      robots: [{ ...r, destination: null }],
      machines: [{ ...c, supply: 1 }],
    });
    expect(() => f.advance()).toThrow();
    expect(f.read().tick).toBe(0);
    expect(f.read().diagnostic).toContain("nobody");
    expect(f.read().machines.find((m) => m.id === c.id)!.product).toBe(1);
  });
  test("read and rejected intervention preserve canonical state/RNG; fullCharge is live", () => {
    const f = factory({ robotCount: 3 }),
      s = f.read();
    expect(() =>
      f.setScenario({ robots: [{ ...s.robots[0]!, x: 100 }] }),
    ).toThrow();
    expect(f.read()).toEqual(s);
    f.read().robots[0]!.energy = 999;
    expect(f.read()).toEqual(s);
    f.setParameters({ fullCharge: 5 });
    expect(f.read().robots.every((r) => r.energy === 350)).toBe(true);
    expect(f.read().parameters.fullCharge).toBe(5);
    expect(() => f.setParameters({ robotCount: 4 })).toThrow();
  });
});
