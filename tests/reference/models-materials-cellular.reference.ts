import { test, expect, describe } from "bun:test";
import { create as interstitial } from "../../models/interstitial-diffusion/model.ts";
import { create as elementary } from "../../models/ca-1d-elementary/model.ts";
import { create as continuous } from "../../models/ca-continuous/model.ts";
import { create as stochastic } from "../../models/ca-stochastic/model.ts";
import { create as brain } from "../../models/brians-brain/model.ts";
import { create as cyclic } from "../../models/cyclic-ca/model.ts";
import { create as smooth } from "../../models/smoothlife/model.ts";
import { create as hex } from "../../models/hex-cell-aggregation/model.ts";
import { create as vants } from "../../models/vants/model.ts";
import { create as turing, directionToNumber, numberToDirection } from "../../models/turing-machine-2d/model.ts";
import { create as fire } from "../../models/fire/model.ts";
import { create as life } from "../../models/life/model.ts";

describe("selected materials source mechanisms", () => {
  test("interstitial closed random walks conserve atoms, hard x and wrapped y", () => {
    const walk = interstitial({
      width: 5,
      height: 5,
      initialBulkConcentration: 0.8,
      initialPopulatedColumnCount: 0,
    });
    const count = walk.read().atoms.length;
    walk.advance(100);
    expect(walk.read().atoms.length).toBe(count);
    expect(
      walk
        .read()
        .atoms.every((a) => a.x >= -2 && a.x <= 2 && a.y >= -2 && a.y <= 2),
    ).toBe(true);
    expect(new Set(walk.read().atoms.map((a) => `${a.x},${a.y}`)).size).toBe(
      count,
    );
    expect(walk.read().profileAt15).toBeDefined();
    walk.setRules({ goMode: "draw-profile" });
    walk.advance();
    expect(walk.read().tick).toBe(0);
    expect(walk.read().atoms.length).toBe(count);
  });
});

describe("selected cellular source rules", () => {
  test("Cyclic palette matches base-colors observed in the original Chromium command center", () => {
    const model = cyclic({ width: 5, height: 5, stateCount: 14 });
    expect(model.read().colorList).toEqual([5, 15, 25, 35, 45, 55, 65, 75, 85, 95, 105, 115, 125, 135]);
  });
  test("elementary startup switch vector has effective rule105; rule actions synchronize", () => {
    const m = elementary({ width: 9, height: 5 });
    expect(m.read().parameters.rule).toBe(105);
    m.setRuleBit("III", true);
    expect(m.read().parameters.rule).toBe(233);
    m.setRules({ rule: 90 });
    expect(m.read().rules.filter((r) => r.next)).toHaveLength(4);
  });
  test("elementary rule preview stops execution and reset restores initialization", () => {
    const m = elementary({ width: 81, height: 31 });
    m.advance();
    m.showRules();
    const tick = m.read().tick;
    m.advance();
    expect(m.read().tick).toBe(tick);
    expect(m.read().rulesShown).toBe(true);
    m.setupSingle();
    expect(m.read().tick).toBe(0);
    expect(m.read().cells.filter((c) => c.on)).toHaveLength(1);
  });
  test("continuous stopped sweep can continue, preserving ticks and copied row", () => {
    const m = continuous({
      width: 5,
      height: 3,
      addConstant: 0,
      maxValue: 0,
      initialization: "random",
    });
    m.advance(10);
    expect(m.read().tick).toBe(2);
    m.advance();
    expect(m.read().tick).toBe(3);
    expect(m.read().cells.every((c) => c.value === 0)).toBe(true);
  });
  test("stochastic source examples and chart flags have explicit actions", () => {
    const m = stochastic({ width: 9, height: 5, example: 5 });
    m.setupExample();
    expect(m.read().parameters).toMatchObject({
      density: 25,
      III: 0,
      IIO: 100,
      IOI: 0,
      IOO: 66,
      OII: 100,
      OIO: 0,
      OOI: 66,
      OOO: 0,
    });
    m.setRules({ plot: false });
    const history = m.read().history;
    m.advance();
    expect(m.read().history).toEqual(history);
    m.setupRandom();
    expect(m.read().tick).toBe(0);
  });
  test("Brian brush chooses erase or paint at begin, retains stroke intent, and has no tick", () => {
    const m = brain({ width: 5, height: 5, initialization: "blank" });
    m.setDrawing(true, 2);
    m.beginBrush({ x: 0, y: 0 });
    m.moveBrush({ x: 1, y: 0 });
    m.endBrush();
    expect(m.read().counts.refractoryFieldCount).toBe(2);
    m.beginBrush({ x: 0, y: 0 });
    m.moveBrush({ x: 1, y: 0 });
    m.endBrush();
    expect(m.read().counts.refractoryFieldCount).toBe(0);
    expect(m.read().tick).toBe(0);
  });
});

describe("selected SmoothLife source equation", () => {
  test("paint is periodic, erase preserves ticks and observations do not advance random", () => {
    const m = smooth({
      width: 9,
      height: 9,
      innerRadius: 1,
      outerRadius: 2,
      paintRadius: 1,
      paintValue: 1,
    });
    m.eraseAll();
    const before = m.read();
    expect(m.visualizeTransition(3)).toHaveLength(9);
    expect(m.read()).toEqual(before);
    m.paint({ x: 4, y: 0 });
    expect(m.read().cells.filter((cell) => cell.value === 1)).toHaveLength(5);
    expect(
      m.read().cells.find((cell) => cell.x === -4 && cell.y === 0)!.value,
    ).toBe(1);
    expect(m.read().tick).toBe(0);
    expect(m.read().randomState).toEqual(before.randomState);
    m.advance(2);
    m.eraseAll();
    expect(m.read().tick).toBe(2);
    expect(m.read().cells.every((cell) => cell.value === 0)).toBe(true);
  });
});

describe("selected bounded hex aggregation", () => {
  test("each successful activation adds one cell and counts canonical live neighbors", () => {
    const m = hex({ width: 9, height: 9, seed: 41 });
    m.advance(80);
    const state = m.read();
    expect(state.tick).toBe(80);
    expect(state.done).toBe(true);
    expect(state.cells.filter((cell) => cell.alive)).toHaveLength(81);
    for (const cell of state.cells)
      expect(cell.liveNeighborCount).toBe(
        cell.neighborIds.filter(
          (id) => state.cells.find((neighbor) => neighbor.id === id)!.alive,
        ).length,
      );
    const before = m.read();
    m.advance();
    expect(m.read()).toEqual(before);
  });
});

describe("selected Vants", () => {
  test("long forward/reverse trajectories exactly recover shared tape and all cardinal orientations", () => {
    for (const seed of [1, 7, 100]) {
      const m = vants({ width: 9, height: 7, vantCount: 4, seed });
      const before = m.read();
      m.advance(250);
      m.reverse(250);
      expect(m.read().tick).toBe(500);
      expect(m.read().agents).toEqual(before.agents);
      expect(m.read().cells).toEqual(before.cells);
      expect(m.read().randomState).toEqual(before.randomState);
    }
  });
});

describe("selected two-dimensional Turing machine", () => {
  test("rule validation, no draws on observation, explicit cardinal conversion", () => {
    const m = turing({ width: 9, height: 9, headCount: 2 });
    const before = m.read();
    expect(m.read()).toEqual(before);
    expect(() => m.setRules([[0, 0, false]])).toThrow();
    expect(() =>
      m.setRules([
        // @ts-expect-error Invalid transition payloads are also rejected at runtime.
        [0, 45, false],
        [0, 0, false],
        [0, 0, false],
        [0, 0, false],
      ]),
    ).toThrow();
    expect(() => m.setConfiguration({ off0State: 2 })).toThrow();
    expect(() => m.setupExample(6)).toThrow();
    expect(m.read()).toEqual(before);
    for (const direction of ["straight", "right", "backwards", "left"] as const)
      expect(numberToDirection(directionToNumber(direction))).toBe(direction);
  });
});

test("fixtures reject sparse/accessor values without invoking getters or changing state", () => {
  for (const [model, set] of [
    [fire({ width: 3, height: 3 }), "setForest"],
    [life({ width: 3, height: 3 }), "setCells"],
  ] as const) {
    const before = model.read();
    const sparse = Array<boolean>(9);
    expect(() =>
      (model as unknown as Record<string, (v: boolean[]) => void>)[set]!(
        sparse,
      ),
    ).toThrow();
    let read = false;
    const getter = Array(9).fill(false) as boolean[];
    Object.defineProperty(getter, 4, {
      get() {
        read = true;
        return true;
      },
    });
    expect(() =>
      (model as unknown as Record<string, (v: boolean[]) => void>)[set]!(
        getter,
      ),
    ).toThrow();
    expect(read).toBe(false);
    expect(model.read()).toEqual(before);
  }
});

test("Life palette changes affect births/deaths only until explicit recolor", () => {
  const m = life({ width: 5, height: 5, initialization: "blank" });
  m.setCells(m.read().cells.map((c) => c.y === 0 && Math.abs(c.x) <= 1));
  const oldColor = m.read().cells.find((c) => c.x === 0 && c.y === 0)!.color;
  const rng = m.read().randomState;
  m.setColors({ foreground: "#ffffff", background: "#000000" });
  expect(m.read().cells.find((c) => c.x === 0 && c.y === 0)!.color).toBe(
    oldColor,
  );
  m.advance();
  expect(m.read().cells.find((c) => c.x === 0 && c.y === 0)!.color).toBe(
    oldColor,
  );
  expect(m.read().cells.find((c) => c.x === 0 && c.y === 1)!.color).toBe(
    "#ffffff",
  );
  m.recolor();
  expect(
    m
      .read()
      .cells.filter((c) => c.living)
      .every((c) => c.color === "#ffffff"),
  ).toBe(true);
  const before = m.read();
  expect(() => m.setColors({ foreground: "red" })).toThrow();
  expect(m.read()).toEqual(before);
  expect(m.read().randomState).toEqual(rng);
});
