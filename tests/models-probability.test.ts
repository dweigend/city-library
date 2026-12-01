import { test, expect, describe } from "bun:test";
import { create as expectedValue } from "../models/expected-value/model.ts";
import { create as partition } from "../models/partition-permutation-distribution/model.ts";
import { create as centralLimit } from "../models/central-limit-theorem/model.ts";
import { create as combinations } from "../models/random-combinations-and-permutations/model.ts";
import { create as mandelbrot } from "../models/mandelbrot/model.ts";
import { create as birthdays, makeMonth } from "../models/birthdays/model.ts";
import { create as galton } from "../models/galton-box/model.ts";
import { create as rabbits } from "../models/binomial-rabbits/model.ts";
import { create as doors } from "../models/three-doors/model.ts";
import { create as patchwork } from "../models/stochastic-patchwork/model.ts";

test("Partition live target reduction preserves signed draws and rejected trial ticks", () => {
  const m = partition({ seed: 1 });
  m.advance();
  const total = m.read().runningTotal;
  expect(total).toBeGreaterThan(2);
  m.setRules({ targetTotal: 2 });
  m.advance(20);
  expect(m.read().tick).toBe(21);
  expect(m.read().runningTotal).toBe(total);
  expect(m.read().successCount).toBe(0);
  expect(
    m
      .read()
      .addends.slice(1)
      .some((n) => n < 0),
  ).toBe(true);
  expect(m.read().addends).toHaveLength(21);
  m.setRules({ targetTotal: total });
  m.advance();
  expect(m.read().successCount).toBe(1);
  expect(m.read().previous).toEqual([total]);
});

test("Expected Value retains setup's empty run and uses the frozen sample size", () => {
  const m = expectedValue({
    ratio0: 0,
    ratio1: 0,
    ratio2: 0,
    ratio3: 1,
    ratio4: 0,
    ratio5: 0,
    ratio6: 0,
    sampleSize: 4,
  });
  expect(m.read().runCount).toBe(1);
  expect(m.read().totals).toEqual([0]);
  expect(m.read().expectedValue).toBe(12);
  m.advance(4);
  expect(m.read().totals).toEqual([0, 12, 12, 12, 12]);
  expect(m.read().mean).toBe(9.6);
  expect(m.read().values).toHaveLength(4);
  expect(m.read().populationCounts).toEqual([0, 0, 0, 225, 0, 0, 0]);
  m.clearSelection();
  expect(m.read().cells.every((t) => t.selected === 0)).toBe(true);
  expect(m.read().tick).toBe(4);
});
test("Expected Value tile allocation conserves all225 and the walk uses cardinal adjacent tiles", () => {
  const m = expectedValue({ seed: 17, setupApart: false, sampleSize: 20 });
  const initial = m.read();
  expect(initial.populationCounts.reduce((a, b) => a + b, 0)).toBe(225);
  expect(initial.cells.every((t) => t.value >= 0 && t.value <= 6)).toBe(true);
  m.advance();
  const s = m.read();
  expect(s.cells.reduce((n, t) => n + t.selected, 0)).toBe(20);
  expect(s.sampleTotal).toBe(s.values.reduce((a, b) => a + b, 0));
  expect(s.walker.x).toBeGreaterThanOrEqual(-7);
  expect(s.walker.y).toBeLessThanOrEqual(7);
  expect(() =>
    expectedValue({
      ratio0: 0,
      ratio1: 0,
      ratio2: 0,
      ratio3: 0,
      ratio4: 0,
      ratio5: 0,
      ratio6: 0,
    }),
  ).toThrow("Cannot set all");
});
test("Partition counts rejected overshoots as trials and stops at requested successes", () => {
  const m = partition({
    targetTotal: 2,
    successCount: 100,
    diminishingSampleSpace: false,
    seed: 17,
  });
  m.advance(10000);
  const s = m.read();
  expect(s.successCount).toBe(100);
  expect(s.done).toBe(true);
  expect(s.series.reduce((a, b) => a + b, 0)).toBe(s.tick);
  expect(s.addends).toHaveLength(s.tick);
  expect(s.previous.reduce((a, b) => a + b, 0)).toBe(2);
  expect(s.addends.reduce((a, b) => a + b, 0)).toBeGreaterThan(200);
  const before = m.read();
  m.advance();
  expect(m.read()).toEqual(before);
});
test("CLT setup is empty, insufficient sampling does not tick, and presets preserve exact populations", () => {
  const m = centralLimit();
  expect(m.read().population).toBe(0);
  m.advance();
  expect(m.read().tick).toBe(0);
  expect(m.read().message).toContain("not enough");
  m.preset(1);
  expect(m.read().population).toBe(31 * 14);
  expect(m.read().parameters.maxValue).toBe(30);
  expect(m.read().expectedValue).toBe(15);
  m.preset(3);
  expect(m.read().population).toBe(16 * 30);
  expect(m.read().people.some((p) => p.x === -15)).toBe(true);
  m.preset(4);
  expect(m.read().population).toBe(60);
  m.advance(3);
  expect(m.read().sampleCount).toBe(3);
  expect(m.read().people.filter((p) => p.chosen)).toHaveLength(10);
  expect(m.read().sums.every((sum, i) => sum === m.read().means[i]! * 10)).toBe(
    true,
  );
});
test("Combination guard, edits, ordered versus multiset matches and source zero ticks", () => {
  const m = combinations({
    seed: 17,
    width: 2,
    height: 1,
    dice: true,
    sampleSize: 100,
  });
  m.advance();
  expect(m.read().attemptCount).toBe(0);
  expect(m.read().instructions).toContain("pick dice");
  m.createCombi();
  m.assignColorOrImage(0);
  m.assignColorOrImage(1);
  m.assignColorOrImage(1);
  m.finishCombi();
  expect(m.read().original).toEqual([0, 1]);
  m.advance(1000);
  const s = m.read();
  expect(s.tick).toBe(0);
  expect(s.attemptCount).toBe(1000);
  expect(s.samplesCounter).toBe(10);
  expect(s.combiSamples).toHaveLength(10);
  expect(s.permisSamples.every((n, i) => n >= s.combiSamples[i]!)).toBe(true);
  expect(s.permisMean!).toBeGreaterThan(s.combiMean!);
  m.hideReveal();
  expect(m.read().hidden).toBe(true);
  m.hideReveal();
  expect(m.read().hidden).toBe(false);
  const before = m.read().original;
  m.createCombi();
  m.assignColorOrImage(0);
  expect(m.read().original).toEqual(before);
});
test("Combination single-success preserves source clearing of sample statistics", () => {
  const m = combinations({
    width: 1,
    height: 1,
    dice: false,
    singleSuccess: true,
  });
  m.createCombi();
  m.finishCombi();
  m.advance(100);
  const s = m.read();
  expect(s.done).toBe(true);
  expect(s.instructions).toContain("Congratulations");
  expect(s.stepCount).toBe(0);
  expect(s.combiSamples).toEqual([]);
  expect(s.attemptCount).toBeGreaterThan(0);
});

test("Canonical Expected Value grid, sampler membership and wrapped movement share one authority", () => {
  const m = expectedValue({ setupApart: false, seed: 17 });
  expect(m.grid.fields).toHaveLength(225);
  expect(m.world.grids).toHaveLength(1);
  expect(Object.is(m.world.grids[0], m.grid)).toBe(true);
  expect(m.world.agents).toHaveLength(1);
  const sampler = m.world.agents[0]!;
  expect(sampler.world).toBe(m.world);
  sampler.move({ to: { x: 7, y: 0 } });
  sampler.rotate({ towards: { x: 8, y: 0 } });
  sampler.move(1);
  expect(sampler.x).toBeCloseTo(-7, 10);
  const field = m.grid.fieldAt(sampler)!;
  expect(m.grid.agentsAt(field)).toEqual([sampler]);
  expect(m.grid.neighbors(field, { neighborhood: "faces" })).toHaveLength(4);
  expect(m.read().walker.x).toBe(sampler.x);
  const before = m.read();
  m.read();
  expect(m.read()).toEqual(before);
  m.advance(2);
  expect(m.world.tick.value).toBe(2);
  expect(m.read().tick).toBe(2);
  expect(m.grid.agentsAt(m.grid.fieldAt(sampler)!)).toEqual([sampler]);
});

test("Mandelbrot snapshots eligible occupants before shared-patch counter updates", () => {
  const m = mandelbrot({ agentCount: 3, throw: 0 });
  for (const agent of m.world.agents) agent.move({ to: { x: 0, y: 0 } });
  const field = m.grid.fieldAt({ x: 0, y: 0 })!;
  field.counter = 114;
  m.advance();
  expect(field.counter).toBe(117);
  expect(m.read().fields.find((p) => p.x === 0 && p.y === 0)!.counter).toBe(
    117,
  );
});

test("Partition and symbolic combination own only a public World clock", () => {
  const p = partition({ successCount: 0 });
  p.advance(20);
  expect(p.world.tick.value).toBe(0);
  p.setRules({ successCount: 100 });
  p.advance(3);
  expect(p.read().tick).toBe(p.world.tick.value);
  expect(p.world.tick.value).toBe(3);
  const c = combinations({ dice: false });
  c.createCombi();
  c.finishCombi();
  c.advance(120);
  expect(c.read().attemptCount).toBe(120);
  expect(c.read().tick).toBe(c.world.tick.value);
  expect(c.world.tick.value).toBe(0);
  expect(c.world.agents).toHaveLength(0);
  expect(c.world.grids).toHaveLength(0);
});

describe("first five source mechanisms", () => {
  test("Birthdays sorts 23 people, colors exactly duplicate dates and counts rooms", () => {
    const m = birthdays({ seed: 17 });
    expect(m.read().days).toHaveLength(365);
    expect(makeMonth("February", 28).at(-1)).toBe("February 28");
    m.advance(50);
    const s = m.read();
    expect(s.tick).toBe(50);
    expect(s.people).toHaveLength(23);
    expect(s.history).toHaveLength(50);
    expect(s.people.map((p) => p.birthday)).toEqual(
      s.people.map((p) => p.birthday).toSorted((a, b) => a - b),
    );
    for (const p of s.people)
      expect(p.matched).toBe(
        s.people.some((q) => p.id !== q.id && p.birthday === q.birthday),
      );
    expect(s.successCount).toBeGreaterThanOrEqual(0);
    expect(s.successCount).toBeLessThanOrEqual(50);
  });
  test("Galton original pegs include row zero and counter geometry", () => {
    const m = galton({
      rowCount: 1,
      ballCount: 1,
      chanceOfBouncingRight: 100,
      pileUp: false,
    });
    expect(m.read().pegs).toHaveLength(3);
    expect(m.read().counters).toHaveLength(3);
    m.advance(150);
    const s = m.read();
    expect(s.done).toBe(true);
    expect(s.ballCount).toBe(1);
    expect(s.particles).toHaveLength(0);
    expect(s.counters.find((c) => c.x === 2)?.count).toBe(1);
    expect(s.counters.reduce((a, c) => a + c.count, 0)).toBe(1);
    const tick = s.tick;
    m.advance();
    expect(m.read().tick).toBe(tick);
  });
  test("Galton live bias affects later bounces and no-pile counters conserve balls", () => {
    const m = galton({
      rowCount: 3,
      ballCount: 10,
      pileUp: false,
      chanceOfBouncingRight: 0,
    });
    m.setRules({ chanceOfBouncingRight: 100 });
    m.advance(1000);
    expect(m.read().counters.find((c) => c.x === 4)?.count).toBe(10);
  });
  test("Rabbit deterministic hop, scale and exact equality stop", () => {
    const m = rabbits({ rabbitCount: 12, hop1: 5, ratio1: 1, ratio2: 0, hopCount: 2 });
    m.advance(3);
    expect(m.read().tick).toBe(2);
    expect(m.read().mean).toBe(10);
    expect(m.read().distribution.reduce((a, p) => a + p.count, 0)).toBe(12);
    m.goOneHop();
    expect(m.read().tick).toBe(3);
    m.advance();
    expect(m.read().tick).toBe(4); // Original equality, not >=.
    m.setRules({ xScaling: 2 });
    m.goOneHop();
    expect(m.read().mean).toBe(25);
    expect(m.read().xScale).toBe(88);
    expect(m.read().rabbits.every((r) => r.x === 12.5)).toBe(true);
  });
  test("Rabbit all-zero ratios retain source first-hop behavior", () => {
    const m = rabbits({ rabbitCount: 3, hop1: 2, ratio1: 0, ratio2: 0, ratio3: 0 });
    m.advance();
    expect(m.read().rabbits.every((r) => r.total === 2)).toBe(true);
  });
  test("Three Doors never leaves another closed door equal to first guess except after switching", () => {
    const m = doors({ contestantCount: 100, seed: 17 });
    m.advance();
    for (const r of m.read().racers) {
      expect(r.hunch === 0 || r.hunch === 100).toBe(true);
      if (r.hunch === 100) expect(r.guess).toBe(r.otherDoor);
      expect(r.y === -35 || r.y === -34).toBe(true);
    }
    m.advance(1000);
    expect(m.read().done).toBe(true);
    expect(m.read().racers.some((r) => r.y === 35)).toBe(true);
    expect(m.read().racers.every((r) => r.y <= 35)).toBe(true);
  });
  test("Patchwork extreme probabilities, live change and accumulating histogram", () => {
    const m = patchwork({ blockSide: 5, targetPercent: 0 });
    expect(m.read().cells.filter((c) => c.inBlock)).toHaveLength(25);
    m.advance(3);
    expect(m.read().samples).toEqual([0, 0, 0]);
    m.setRules({ targetPercent: 100 });
    m.advance(2);
    expect(m.read().targetCount).toBe(25);
    expect(m.read().samples).toEqual([100, 100, 0, 0, 0]);
    expect(m.read().histogram).toEqual([
      { percent: 0, count: 3 },
      { percent: 100, count: 2 },
    ]);
  });
});

describe("canonical public Agent/Grid/World composition", () => {
  test("Birthdays creates real world members, moves their canonical positions, and deletes the old room", () => {
    const model = birthdays({ seed: 17 });
    expect(model.world.agents).toHaveLength(0);
    expect(model.world.space?.boundary).toEqual({ x: "hard", y: "wrap" });
    model.advance();
    const room = model.world.agents;
    const snapshot = model.read();
    expect(room).toHaveLength(23);
    for (const agent of room) {
      expect(agent.world).toBe(model.world);
      expect(agent.alive).toBe(true);
      expect(snapshot.people.some((person) => person.id === agent.id)).toBe(
        false,
      );
      const person = snapshot.people.find(
        (person) => "displayId" in agent && person.id === agent.displayId,
      )!;
      expect({ x: person.x, y: person.y }).toEqual({ x: agent.x, y: agent.y });
      expect(Reflect.set(person, "y", -100)).toBe(false);
    }
    model.advance();
    expect(model.world.tick.value).toBe(2);
    expect(model.read().tick).toBe(2);
    expect(model.world.agents).toHaveLength(23);
    for (const old of room) {
      expect(old.alive).toBe(false);
      expect(old.world).toBeUndefined();
      expect(model.world.agents.includes(old)).toBe(false);
    }
    expect(snapshot.tick).toBe(1);
  });

  test("Patchwork observation is a detached projection of the sole canonical wrapped grid", () => {
    const model = patchwork({ blockSide: 3, targetPercent: 100 });
    expect(model.world.grids).toHaveLength(1);
    expect(Object.is(model.world.grids[0], model.grid)).toBe(true);
    expect(model.world.agents).toHaveLength(0);
    expect(model.grid.fields).toHaveLength(441);
    expect(model.grid.space.boundary).toEqual({ x: "wrap", y: "wrap" });
    expect(model.grid.fieldAt({ x: 11, y: 0 })).toBe(
      model.grid.fieldAt({ x: -10, y: 0 }),
    );
    const center = model.grid.fieldAt({ x: 0, y: 0 })!;
    const initial = model.read();
    center.target = true;
    expect(model.read().targetCount).toBe(1);
    expect(initial.targetCount).toBe(0);
    expect(
      initial.cells.find((cell) => cell.x === 0 && cell.y === 0)?.target,
    ).toBe(false);
    model.advance();
    expect(model.world.tick.value).toBe(1);
    expect(model.read().tick).toBe(1);
    expect(model.grid.fields.filter((field) => field.target)).toHaveLength(9);
    expect(model.read().targetCount).toBe(9);
    for (const field of model.grid.fields) {
      const dto = model
        .read()
        .cells.find((cell) => cell.id === field.displayId)!;
      expect(dto.id).not.toBe(field.id);
      expect(dto.target).toBe(field.target);
      expect(dto.drawn).toBe(field.drawn);
      expect(Reflect.set(dto, "target", false)).toBe(false);
    }
  });
});
