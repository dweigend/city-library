import { test, expect, describe } from "bun:test";
import { create as sandpile } from "../models/sandpile/model.ts";
import { create as ising } from "../models/ising/model.ts";
import { create as sand } from "../models/sand/model.ts";
import { create as solid } from "../models/solid-diffusion/model.ts";
import { create as heat } from "../models/heat-diffusion/model.ts";
import { create as crystal } from "../models/crystallization-basic/model.ts";
import { create as interstitial } from "../models/interstitial-diffusion/model.ts";
import { create as dla } from "../models/dla/model.ts";
import { create as elementary, elementaryTransition, listRules } from "../models/ca-1d-elementary/model.ts";
import { create as continuous, fractionalPart, iteratedMap } from "../models/ca-continuous/model.ts";
import { create as stochastic, entropy, binaryListToIndex } from "../models/ca-stochastic/model.ts";
import { create as brain, brainTransition } from "../models/brians-brain/model.ts";
import { create as cyclic, cyclicOffsets, presets } from "../models/cyclic-ca/model.ts";
import { create as smooth, sigmoid, transition } from "../models/smoothlife/model.ts";
import { create as hex } from "../models/hex-cell-aggregation/model.ts";
import { create as vants } from "../models/vants/model.ts";
import { create as turing, type Rule } from "../models/turing-machine-2d/model.ts";
import { create as fire } from "../models/fire/model.ts";
import { create as life } from "../models/life/model.ts";
import { create as oil } from "../models/percolation/model.ts";

test("sandpile deterministic open avalanche oracle and pure exploration", () => {
  const model = sandpile({
    width: 3,
    height: 3,
    initial: "uniform",
    grainsPerField: 3,
    dropLocation: "center",
  });
  const state = model.read();
  const result = model.exploreAt(0, 0);
  expect(result.size).toBe(9);
  expect(result.lifetime).toBe(3);
  expect(model.read().randomState).toEqual(state.randomState);
  model.advance();
  expect(model.read().cells.map((c) => c.n)).toEqual([
    1, 3, 1, 3, 0, 3, 1, 3, 1,
  ]);
  expect(model.read().total).toBe(16);
  expect(model.read().average).toBe(16 / 9);
  const snapshot = model.read();
  expect(() => model.dropAt(10, 0)).toThrow();
  expect(model.read()).toEqual(snapshot);
});

test("Ising exact energy branches and default widgets", () => {
  const defaults = ising({ width: 3, height: 3 });
  expect(defaults.read().parameters.temperature).toBe(2.27);
  expect(defaults.read().parameters.probabilityOfSpinUp).toBe(50);
  const m = ising({
    width: 3,
    height: 3,
    temperature: 0,
    probabilityOfSpinUp: 100,
  });
  const before = m.read().randomState;
  expect(m.updateAt(0, 0)).toBe(false);
  expect(m.read().randomState).toEqual(before);
  const values = m.read().cells.map((c) => (c.x === 0 && c.y === 0 ? -1 : 1));
  m.setSpins(values);
  expect(m.updateAt(0, 0)).toBe(true);
  expect(m.read().sumOfSpins).toBe(9);
  const saved = m.read();
  expect(() => m.setSpins([0])).toThrow();
  expect(m.read()).toEqual(saved);
  m.advance(2);
  expect(m.read().tick).toBe(2000);
  expect(m.read().magnetization).toBe(1);
});

test("Sand snapshots read old colors, spout precedes movement and dump does not tick", () => {
  const m = sand({ width: 9, height: 9, releaseChance: 0, density: 0 });
  m.setSand([{ x: 0, y: 2 }]);
  m.moveAllSand();
  expect(
    m
      .read()
      .cells.filter((c) => c.status === "sand")
      .map((c) => [c.x, c.y]),
  ).toEqual([[0, 1]]);
  const tick = m.read().tick;
  m.dumpSand();
  expect(m.read().tick).toBe(tick);
  // X wrapping is inherited from public Grid field lookup; grain moves down at edge.
  m.setSand([{ x: 4, y: 2 }]);
  m.moveAllSand();
  expect(m.read().cells.find((c) => c.x === 4 && c.y === 1)!.status).toBe(
    "sand",
  );
  const saved = m.read();
  expect(() => m.setSand([{ x: 0, y: -4 }])).toThrow();
  expect(m.read()).toEqual(saved);
});

test("Solid diffusion preserves canonical atomic identities, species and exclusion", () => {
  const m = solid({ width: 5, height: 3, seed: 22 });
  const before = m.read();
  const ids = before.atoms.map((a) => a.id).sort();
  m.advance(100);
  const after = m.read();
  expect(after.atoms.map((a) => a.id).sort()).toEqual(ids);
  expect(after.atoms.filter((a) => a.color === "green").length).toBe(6);
  expect(after.atoms.filter((a) => a.color === "blue").length).toBe(6);
  expect(after.vacancyCount).toBe(3);
  expect(new Set(after.atoms.map((a) => `${a.x},${a.y}`)).size).toBe(12);
  m.setAtoms([
    { x: -1, y: 0, color: "green" },
    { x: 2, y: 0, color: "blue" },
  ]);
  m.moveAtomToHere(0, 0);
  expect(m.read().atoms.find((a) => a.color === "green")!.x).toBe(0);
  expect(m.read().tick).toBe(0);
  const state = m.read();
  expect(() =>
    m.setAtoms([
      { x: 0, y: 0, color: "green" },
      { x: 0, y: 0, color: "blue" },
    ]),
  ).toThrow();
  expect(m.read()).toEqual(state);
});

// Source's cellular proposals may merge; a conservation fix would change the model.
test("Sand simultaneous proposals deliberately coalesce competing grains", () => {
  const m = sand({ width: 9, height: 9, releaseChance: 0 });
  m.setSand([
    { x: -1, y: 1 },
    { x: 1, y: 1 },
    { x: -1, y: 0 },
    { x: 1, y: 0 },
    { x: -2, y: 0 },
    { x: 2, y: 0 },
  ]);
  m.moveAllSand();
  expect(m.read().cells.filter((c) => c.status === "sand").length).toBe(5);
  expect(m.read().cells.find((c) => c.x === 0 && c.y === 0)!.status).toBe(
    "sand",
  );
});

describe("selected materials source mechanisms", () => {
  test("heat patch updates are sequential old-temperature writes and clamp strips", () => {
    const plate = heat({
      width: 11,
      height: 11,
      initialPlateTemp: 44,
      leftTemp: 44,
      rightTemp: 44,
      topTemp: 44,
      bottomTemp: 44,
    });
    plate.setTemperatures(
      plate.read().cells.map((c) => (c.x === 0 && c.y === 0 ? 100 : 44)),
    );
    const d = plate.read().heatDiffusivity;
    plate.updateFieldAt(0, 0);
    const center = d * 176 + (1 - 4 * d) * 100;
    expect(
      plate.read().cells.find((c) => c.x === 0 && c.y === 0)!.temperature,
    ).toBeCloseTo(center, 12);
    plate.updateFieldAt(1, 0);
    const neighbor = d * (center + 3 * 44) + (1 - 4 * d) * 44;
    expect(
      plate.read().cells.find((c) => c.x === 1 && c.y === 0)!.temperature,
    ).toBeCloseTo(neighbor, 12);
    plate.setRules({ leftTemp: 10 });
    plate.updateFieldAt(-3, 0);
    expect(
      plate.read().cells.find((c) => c.x === -3 && c.y === 0)!.temperature,
    ).toBe(10);
    expect(plate.read().tick).toBe(0);
    plate.updateAlpha("silver");
    expect(plate.read().parameters.alpha).toBe(1.7004);
    plate.updateAlpha("other");
    expect(plate.read().parameters.alpha).toBe(1.7004);
  });
  test("crystallization freezes below its source color threshold and stops before another tick", () => {
    const atom = crystal({ width: 1, height: 1 });
    expect(atom.read().atoms[0]!.sidesExposed).toBe(8);
    atom.advance();
    expect(atom.read().atoms[0]!.temp).toBe(390);
    expect(atom.read().tempRange).toBeCloseTo(1000 / 6, 12);
    expect(atom.read().frozenCount).toBe(0); // source <0 color index, not temp<melting
    expect(atom.read().atoms[0]!.colorIndex).toBe(0);
    expect(atom.read().atoms[0]!.color).toBe(8.9);
    atom.advance(5);
    expect(atom.read().tick).toBe(1);
    expect(atom.read().done).toBe(true);
    const colder = crystal({ width: 1, height: 1, meltingTemp: 600 });
    colder.advance();
    expect(colder.read().frozenCount).toBe(1);
  });
  test("crystallization cooling sees preceding atom writes within the pass", () => {
    const metal = crystal({ width: 3, height: 1 });
    const cells = metal.read().atoms;
    const left = cells.find((a) => a.x === -1)!,
      center = cells.find((a) => a.x === 0)!;
    metal.coolAgents(left.id);
    // left neighborhood includes itself and center, own is counted twice.
    const first = (3 * 1550 + 7 * 100) / 10;
    expect(metal.read().atoms.find((a) => a.id === left.id)!.temp).toBe(first);
    metal.coolAgents(center.id);
    const second = (first + 3 * 1550 + 6 * 100) / 10;
    expect(metal.read().atoms.find((a) => a.id === center.id)!.temp).toBe(
      second,
    );
    expect(metal.read().tick).toBe(0);
  });
  test("interstitial occupancy exclusion, reservoirs, concentration edits and max-tick barrier", () => {
    const closed = interstitial({
      width: 5,
      height: 5,
      initialBulkConcentration: 0,
      initialPopulatedColumnCount: 0,
      maxTicks: 2,
    });
    closed.setProfile([1, 1, 1, 1, 1]);
    closed.advance(10);
    expect(closed.read().atoms.length).toBe(25);
    expect(new Set(closed.read().atoms.map((a) => `${a.x},${a.y}`)).size).toBe(
      25,
    );
    expect(closed.read().profile.every((p) => p.concentration === 1)).toBe(
      true,
    );
    expect(closed.read().tick).toBe(2);
    closed.drawColumn(0, 0);
    expect(closed.read().atoms.length).toBe(20);
    expect(closed.read().tick).toBe(0);
    expect(closed.read().latticeVisible).toBe(false);
    closed.setRules({
      constantLeftSurface: true,
      leftSurfaceConcentration: 1,
      constantRightSurface: true,
      rightSurfaceConcentration: 0,
    });
    closed.advance();
    expect(closed.read().profile[0]!.concentration).toBe(1);
    expect(closed.read().profile.at(-1)!.concentration).toBe(0);
  });
  test("DLA initial birth throttle, continuous radial motion, natural growth and terminal barrier", () => {
    const cluster = dla({
      width: 21,
      height: 21,
      wiggleAngle: 0,
      useWholeWorld: false,
      maxParticleCount: 1,
    });
    cluster.advance();
    expect(cluster.read().agents.length).toBe(0);
    const id = cluster.makeNewAgent();
    expect(
      Math.hypot(cluster.read().agents[0]!.x, cluster.read().agents[0]!.y),
    ).toBeCloseTo(1.5, 12);
    cluster.wander(id);
    expect(
      Math.hypot(cluster.read().agents[0]!.x, cluster.read().agents[0]!.y),
    ).toBeCloseTo(0.5, 12);
    const growing = dla({
      width: 21,
      height: 21,
      useWholeWorld: false,
      maxParticleCount: 20,
      seed: 10,
    });
    growing.advance(500);
    expect(
      growing.read().cells.filter((c) => c.occupied).length,
    ).toBeGreaterThan(1);
    expect(growing.read().radius).toBeGreaterThan(0);
    expect(growing.read().done).toBe(true);
    const tick = growing.read().tick;
    growing.advance(10);
    expect(growing.read().tick).toBe(tick);
  });
  test("invalid thermal fixtures leave temperatures and concentrations unchanged", () => {
    const plate = heat({ width: 11, height: 11 });
    const first = plate.read();
    expect(() => plate.setTemperatures([NaN])).toThrow();
    expect(plate.read()).toEqual(first);
    const diffusing = interstitial({ width: 5, height: 5 });
    const original = diffusing.read();
    expect(() => diffusing.setProfile([0, 0, NaN, 0, 0])).toThrow();
    expect(diffusing.read()).toEqual(original);
  });
});

describe("selected cellular source rules", () => {
  test("all 256 elementary rules match their eight independent bits", () => {
    for (let rule = 0; rule < 256; rule++)
      for (let i = 0; i < 8; i++)
        expect(
          elementaryTransition(
            rule,
            Boolean(i & 4),
            Boolean(i & 2),
            Boolean(i & 1),
          ),
        ).toBe(Boolean((rule >> i) & 1));
    expect(
      listRules(90)
        .filter((r) => r.next)
        .map((r) => r.pattern),
    ).toEqual(["OOI", "OII", "IOO", "IIO"]);
  });
  test("elementary wraps horizontally and stops before the bottom continuation tick", () => {
    const m = elementary({ width: 5, height: 3, rule: 90 });
    m.advance(3);
    expect(m.read().tick).toBe(2);
    expect(m.read().done).toBe(true);
    m.advance();
    expect(m.read().tick).toBe(3);
    expect(m.read().row).toBe(0);
    expect(m.read().done).toBe(false);
    const a = elementary({ width: 5, height: 3, rule: 90, autoContinue: true });
    a.advance(7);
    expect(a.read().tick).toBe(7);
  });
  test("continuous equation includes self and two parents, precision and fractional part", () => {
    expect(fractionalPart(-1.25)).toBe(-0.25);
    expect(iteratedMap(1, 0, 6)).toBe(0);
    expect(iteratedMap(1 / 3, 0.47, 6)).toBe(0.803333);
    const m = continuous({ width: 5, height: 3, precisionLevel: 6 });
    m.advance();
    const next = m.read().cells.filter((c) => c.y === 0);
    expect(next.map((c) => c.value)).toEqual([
      0.47, 0.803333, 0.803333, 0.803333, 0.47,
    ]);
  });
  test("stochastic probability-zero rules consume no step RNG; 100 consumes one draw per cell", () => {
    const zero = stochastic({ width: 9, height: 5, density: 0 });
    const rng = zero.read().randomState;
    zero.advance();
    expect(zero.read().randomState).toEqual(rng);
    const full = stochastic({ width: 9, height: 5, density: 0, OOO: 100 });
    const before = full.read().randomState;
    full.advance();
    expect(full.read().randomState).not.toEqual(before);
    expect(full.read().cells.filter((c) => c.y === 1 && c.on)).toHaveLength(9);
  });
  test("four-cell distribution excludes only last starting x, and entropy uses correlation length4", () => {
    const m = stochastic({ width: 9, height: 5, density: 0 });
    expect(m.read().probabilities).toEqual([1, ...Array<number>(15).fill(0)]);
    expect(m.read().entropy).toEqual({ topological: 0, metric: -0 });
    expect(entropy(Array<number>(16).fill(1 / 16))).toEqual({
      topological: 1,
      metric: 1,
    });
    expect(binaryListToIndex([1, 0, 1, 1])).toBe(11);
  });
  test("stochastic absorbing continuation stops without a tick and manual Continue copies bottom", () => {
    const m = stochastic({
      width: 9,
      height: 3,
      density: 0,
      OOO: 0,
      autoContinue: true,
    });
    m.advance(10);
    expect(m.read().tick).toBe(2);
    expect(m.read().absorbing).toBe(true);
    m.continueRun();
    expect(m.read().done).toBe(false);
    m.advance();
    expect(m.read().tick).toBe(3);
  });
  test("Brian's Brain has eight-neighbor toroidal birth and mandatory refractory phase", () => {
    expect(brainTransition(0, 2)).toBe(1);
    expect(brainTransition(1, 2)).toBe(2);
    expect(brainTransition(2, 2)).toBe(0);
    const m = brain({ width: 5, height: 5, initialization: "blank" });
    m.setCells(
      m.read().cells.map((c) => (c.x === -2 && Math.abs(c.y) === 1 ? 1 : 0)),
    );
    m.advance();
    expect(m.read().cells.find((c) => c.x === 2 && c.y === 0)!.state).toBe(1);
  });
  test("cyclic source presets and both radius geometries are distinct", () => {
    expect(cyclicOffsets(2, "moore")).toHaveLength(24);
    expect(cyclicOffsets(2, "von-neumann")).toHaveLength(12);
    expect(Object.keys(presets)).toHaveLength(20);
    const m = cyclic({ width: 9, height: 9, preset: "diamond-spirals" });
    expect(m.read().parameters).toMatchObject({
      radius: 1,
      threshold: 1,
      stateCount: 14,
      neighborhood: "von-neumann",
    });
    expect(m.read().colorList).toHaveLength(14);
  });
  test("cyclic updates synchronously and impossible threshold freezes source states", () => {
    const m = cyclic({
      width: 5,
      height: 5,
      preset: "custom",
      radius: 1,
      stateCount: 3,
      threshold: 9,
    });
    const before = m.read();
    m.advance();
    expect(m.read().cells).toEqual(before.cells);
    expect(m.read().warning).not.toBe("");
    m.setThreshold(1);
    m.setCells(m.read().cells.map((c) => (c.x === 2 && c.y === 0 ? 1 : 0)));
    m.advance();
    expect(m.read().cells.find((c) => c.x === -2 && c.y === 0)!.state).toBe(1);
  });
});

describe("selected SmoothLife source equation", () => {
  test("discrete Euclidean disk and annulus have exact normalizers, include self and wrap", () => {
    const m = smooth({ width: 9, height: 9, innerRadius: 1, outerRadius: 2 });
    expect(m.read().innerCount).toBe(5);
    expect(m.read().outerCount).toBe(8);
    // A corner impulse contributes to both sides of the periodic boundary.
    m.setCells(
      m.read().cells.map((cell) => (cell.x === -4 && cell.y === -4 ? 1 : 0)),
    );
    const settings = m.read().parameters;
    m.advance();
    expect(
      m.read().cells.find((cell) => cell.x === 4 && cell.y === -4)!.value,
    ).toBe(transition(0, 1 / 5, settings));
    expect(
      m.read().cells.find((cell) => cell.x === 3 && cell.y === -4)!.value,
    ).toBe(transition(1 / 8, 0, settings));
  });
  test("unique periodic neighbors on a tiny torus and source's cutoff", () => {
    const m = smooth({ width: 3, height: 3, innerRadius: 0, outerRadius: 2 });
    expect(m.read().innerCount).toBe(1);
    expect(m.read().outerCount).toBe(8);
    m.setCells(m.read().cells.map(() => 1e-4));
    m.advance();
    for (const cell of m.read().cells)
      expect(cell.value).toBe(transition(0, 0, m.read().parameters));
    expect(() =>
      smooth({ width: 3, height: 3, innerRadius: 0, outerRadius: 0.5 }),
    ).toThrow();
  });
  test("live rules are atomic, radii remain setup-only and numerical guards reject invalid equations", () => {
    const m = smooth({ width: 9, height: 9, innerRadius: 1, outerRadius: 2 });
    const before = m.read();
    expect(() => m.setRules({ innerStepWidth: 0 })).toThrow();
    // @ts-expect-error Radius changes require setup, as cached in the source.
    expect(() => m.setRules({ outerRadius: 4 })).toThrow();
    expect(m.read()).toEqual(before);
    expect(() => m.setCells(Array(81).fill(Infinity))).toThrow();
    expect(m.read()).toEqual(before);
    expect(() => sigmoid(0, 0, 0)).toThrow();
    expect(() => transition(2, 0, before.parameters)).toThrow();
    expect(m.read().tick).toBe(0);
  });
});

describe("selected bounded hex aggregation", () => {
  test("six source offset neighbors are reciprocal and bounded", () => {
    const m = hex({ width: 9, height: 9 });
    const state = m.read();
    const center = state.cells.find((cell) => cell.x === 0 && cell.y === 0)!;
    expect(center.neighborIds).toHaveLength(6);
    expect(
      center.neighborIds
        .map((id) => state.cells.find((cell) => cell.id === id)!)
        .map((cell) => `${cell.x},${cell.y}`)
        .sort(),
    ).toEqual(["-1,-1", "-1,0", "0,-1", "0,1", "1,-1", "1,0"]);
    expect(
      state.cells.find((cell) => cell.x === -4 && cell.y === -4)!.neighborIds
        .length,
    ).toBeLessThan(6);
    for (const cell of state.cells)
      for (const id of cell.neighborIds)
        expect(
          state.cells.find((neighbor) => neighbor.id === id)!.neighborIds,
        ).toContain(cell.id);
  });
  test("pending switch edits apply only on read-switches and terminal state can recover", () => {
    const m = hex({ width: 9, height: 9 });
    m.setSwitches({
      oneNeighbor: false,
      twoNeighbors: false,
      threeNeighbors: false,
      fourNeighbors: false,
      fiveNeighbors: false,
      sixNeighbors: false,
    });
    expect(m.read().eligibleCount).toBe(6);
    m.readSwitches();
    expect(m.read().done).toBe(true);
    m.advance(50);
    expect(m.read().tick).toBe(0);
    m.readSwitches([1]);
    expect(m.read().done).toBe(false);
    m.advance();
    expect(m.read().tick).toBe(1);
    const before = m.read();
    expect(() => m.readSwitches([0, 1])).toThrow();
    expect(() => m.readSwitches([1, 7])).toThrow();
    expect(m.read()).toEqual(before);
    expect(() => hex({ width: 4 })).toThrow();
  });
});

describe("selected Vants", () => {
  test("tape toggles after moving and old snapshots remain detached", () => {
    const m = vants({ width: 9, height: 9, seed: 1 });
    const before = m.read();
    const head = before.agents[0]!;
    m.advance();
    const after = m.read();
    const dx = head.heading === 90 ? 1 : head.heading === 270 ? -1 : 0;
    const dy = head.heading === 0 ? 1 : head.heading === 180 ? -1 : 0;
    expect(after.agents[0]!.x).toBe(dx);
    expect(after.agents[0]!.y).toBe(dy);
    expect(after.agents[0]!.heading).toBe((head.heading + 90) % 360);
    expect(after.cells.find((cell) => cell.x === dx && cell.y === dy)!.on).toBe(
      true,
    );
    expect(before.cells.every((cell) => !cell.on)).toBe(true);
    expect(() => m.reverse(NaN)).toThrow();
    expect(m.read().tick).toBe(1);
  });
});

describe("selected two-dimensional Turing machine", () => {
  test("source default differs from example 1, which resets tape and clock", () => {
    const m = turing({ width: 9, height: 9, headCount: 1 });
    expect(m.read().rules).toEqual([
      [1, 180, true],
      [0, 90, true],
      [0, 0, true],
      [1, 270, true],
    ]);
    m.advance(10);
    m.setupExample(1);
    expect(m.read().tick).toBe(0);
    expect(m.read().rules).toEqual([
      [1, 180, true],
      [1, 90, true],
      [0, 180, true],
      [1, 270, true],
    ]);
    expect(m.read().cells.every((cell) => !cell.on)).toBe(true);
    expect(m.read().agents[0]!.state).toBe(0);
  });
  test("all four combinations select their own rule, and writes precede movement", () => {
    const m = turing({ width: 9, height: 9, headCount: 1, colorPaths: false });
    const table: readonly Rule[] = [
      [1, 90, true],
      [0, 180, true],
      [1, 0, false],
      [0, 270, false],
    ];
    m.setRules(table);
    const visited = new Set<number>();
    for (let i = 0; i < 100; i++) {
      const before = m.read();
      const head = before.agents[0]!;
      const cell = before.cells.find(
        (cell) => cell.x === head.x && cell.y === head.y,
      )!;
      const index = (cell.on ? 2 : 0) + head.state;
      visited.add(index);
      m.advance();
      const after = m.read();
      const result = after.agents[0]!;
      expect(result.state).toBe(table[index]![0]);
      expect(result.heading).toBe((head.heading + table[index]![1]) % 360);
      expect(after.cells.find((next) => next.id === cell.id)!.on).toBe(
        table[index]![2],
      );
    }
    expect([...visited].sort()).toEqual([0, 1, 2, 3]);
  });
  test("multiple heads all read the old tape before source-ordered conflicting writes", () => {
    const m = turing({ width: 5, height: 3, headCount: 8, seed: 4 });
    const table: readonly Rule[] = [
      [1, 90, true],
      [0, 180, false],
      [0, 270, false],
      [1, 0, true],
    ];
    m.setRules(table);
    for (let i = 0; i < 30; i++) {
      const before = m.read();
      const writes = new Map<string, { on: boolean; color: number }[]>();
      for (const head of before.agents) {
        const cell = before.cells.find(
          (cell) => cell.x === head.x && cell.y === head.y,
        )!;
        const rule = table[(cell.on ? 2 : 0) + head.state]!;
        const group = writes.get(cell.id) ?? [];
        group.push({ on: rule[2], color: rule[2] ? head.foreground : 0 });
        writes.set(cell.id, group);
      }
      m.advance();
      const after = m.read();
      for (const head of before.agents) {
        const cell = before.cells.find(
          (cell) => cell.x === head.x && cell.y === head.y,
        )!;
        const rule = table[(cell.on ? 2 : 0) + head.state]!;
        expect(
          after.agents.find((result) => result.id === head.id)!.state,
        ).toBe(rule[0]);
      }
      for (const cell of after.cells) {
        const group = writes.get(cell.id);
        if (group)
          expect(
            group.some(
              (write) =>
                write.on === cell.on && write.color === cell.colorNumber,
            ),
          ).toBe(true);
        else
          expect(cell).toEqual(before.cells.find((old) => old.id === cell.id)!);
      }
    }
  });
});

test("Life gesture retains paint/erase latch until release, without time or RNG", () => {
  const m = life({ width: 5, height: 5, initialization: "blank" });
  const rng = m.read().randomState;
  m.setCell({ x: 1, y: 0 }, true);
  m.setDrawing(true);
  m.beginBrush({ x: 0, y: 0 });
  m.moveBrush({ x: 1, y: 0 });
  m.endBrush();
  expect(m.read().counts.livingFieldCount).toBe(2);
  m.beginBrush({ x: 1, y: 0 });
  m.moveBrush({ x: 0, y: 0 });
  m.moveBrush({ x: -1, y: 0 });
  m.endBrush();
  expect(m.read().counts.livingFieldCount).toBe(0);
  m.moveBrush({ x: 2, y: 0 });
  expect(m.read().counts.livingFieldCount).toBe(0);
  expect(m.read().tick).toBe(0);
  expect(m.read().history.length).toBe(1);
  expect(m.read().randomState).toEqual(rng);
  m.setDrawing(false);
  m.beginBrush({ x: 0, y: 0 });
  expect(m.read().counts.livingFieldCount).toBe(0);
});

test("Life wraps Moore neighborhoods and never stops a stable board", () => {
  const m = life({ width: 5, height: 5, initialization: "blank" });
  m.setCells(m.read().cells.map((c) => c.y === 0 && [2, -2, -1].includes(c.x)));
  m.advance();
  expect(
    m
      .read()
      .cells.filter((c) => c.living)
      .map((c) => [c.x, c.y]),
  ).toEqual([
    [-2, -1],
    [-2, 0],
    [-2, 1],
  ]);
  m.setCells(Array(25).fill(false));
  m.advance(1005);
  expect(m.read().tick).toBe(1006);
  expect(m.read().done).toBe(false);
  expect(m.read().history.length).toBe(1001);
  expect(m.read().history[0]!.tick).toBe(0);
});

test("Fire hard boundaries, unconditional ignition and complete fade", () => {
  const m = fire({ width: 5, height: 3, density: 0 });
  m.setForest(m.read().cells.map((c) => c.x === 2));
  m.advance(100);
  expect(m.read().counts).toEqual({ treeCount: 3, fireCount: 0, emberCount: 0 });
  expect(m.read().tick).toBe(12);
  expect(m.read().burnedTreeCount).toBe(0);
  expect(
    m
      .read()
      .cells.filter((c) => c.status === "burned")
      .every((c) => c.emberColor < 11.5),
  ).toBe(true);
  const before = m.read();
  m.advance(5);
  expect(m.read()).toEqual(before);
});

test("Percolation sequential retries consume a new draw after a failed parent entry", () => {
  // Seed 2: parent 3 fails at column 2 (0.8753), parent 1 retries and succeeds (0.1140).
  // Both outer destinations fail, so a once-per-destination implementation leaves no front.
  const m = oil({ width: 5, height: 5, porosity: 50, seed: 2 });
  m.setFront([1, 3]);
  m.advance();
  expect(m.read().totalOil).toBe(2);
  expect(
    m
      .read()
      .cells.filter((c) => c.kind === "oil")
      .map((c) => c.column),
  ).toEqual([2]);
  expect(m.read().randomState.continuation.word).toBe(1135788948);
});

test("Percolation empty front stays stopped and invalid setters are atomic", () => {
  const m = oil({ width: 3, height: 3 });
  m.setFront([]);
  const before = m.read();
  m.advance(100);
  expect(m.read()).toEqual(before);
  for (const value of [[1, 1], [0], [3], Array<number>(1)]) {
    expect(() => m.setFront(value)).toThrow();
    expect(m.read()).toEqual(before);
  }
  m.setRules({ porosity: 99 });
  expect(m.read().done).toBe(true);
});
