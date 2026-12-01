import { test, expect } from "bun:test";
import { model as attachment } from "../models/preferential-attachment/model.ts";
import { model as voting } from "../models/voting/model.ts";
import { model as wolf } from "../models/wolf-sheep-predation/model.ts";
import { model as wealth, wealthClass, profitableHeading, harvestedWealth } from "../models/wealth-distribution/model.ts";
import { create } from "../models/segregation/model.ts";

test("attachment always grows a simple tree and seeded observations remain independent", () => {
  const first = attachment.create({ seed: 12 });
  const second = attachment.create({ seed: 12 });
  first.advance(30);
  second.advance(30);
  const state = first.read();
  expect(state.nodeCount).toBe(32);
  expect(state.edgeCount).toBe(31);
  expect(state.nodes.reduce((sum, node) => sum + node.degree, 0)).toBe(62);
  expect(state.nodes.map((node) => node.degree)).toEqual(
    second.read().nodes.map((node) => node.degree),
  );
  expect(state.edges.every((edge) => edge.from !== edge.to)).toBe(true);
  const degreeTotal = state.distribution.reduce(
    (sum, point) => sum + point.count,
    0,
  );
  expect(degreeTotal).toBe(32);
});

test("voting fixed point stops before tick and live rule changes can restart a tied state", () => {
  const instance = voting.create({ width: 3, height: 3 });
  instance.setVotes([1, 1, 1, 1, 0, 0, 0, 0, 0]);
  instance.setRules({ awardCloseCallsToLoser: true });
  instance.advance(10);
  expect(instance.read().tick).toBe(0);
  expect(instance.read().done).toBe(true);
  instance.setRules({ awardCloseCallsToLoser: false });
  instance.advance(1);
  expect(instance.read().tick).toBe(1);
  expect(instance.read().counts.zeroVoteCount).toBe(9);
  const state = instance.read();
  expect(() => instance.setVotes(Array<number>(9))).toThrow();
  expect(() => instance.setRules({ changeVote: 1 } as never)).toThrow();
  expect(instance.read()).toEqual(state);
});

test("wolf source termination and zero-energy boundary retain successful-step clocks", () => {
  const empty = wolf.create({ initialSheepCount: 0, initialWolfCount: 0 });
  empty.advance(100);
  expect(empty.read().tick).toBe(0);
  expect(empty.read().done).toBe(true);
  const lone = wolf.create({
    initialSheepCount: 0,
    initialWolfCount: 1,
    wolfGain: 0,
    wolfReproduce: 0,
  });
  expect(lone.read().agents[0]!.energy).toBe(0);
  lone.advance(100);
  expect(lone.read().tick).toBe(1);
  expect(lone.read().counts.wolfCount).toBe(0);
  expect(lone.read().history.map((point) => point.tick)).toEqual([0, 1]);
});

test("both wolf modes are deterministic per seed and observations are detached", () => {
  for (const mode of ["sheep-wolves", "sheep-wolves-grass"] as const) {
    const first = wolf.create({
      mode,
      initialSheepCount: 20,
      initialWolfCount: 10,
      seed: 17,
    });
    const second = wolf.create({
      mode,
      initialSheepCount: 20,
      initialWolfCount: 10,
      seed: 17,
    });
    const captured = first.read();
    first.advance(5);
    second.advance(5);
    expect(first.read().counts).toEqual(second.read().counts);
    expect(first.read().randomState).toEqual(second.read().randomState);
    expect(captured.tick).toBe(0);
    expect(captured.agents.length).toBe(30);
    expect(
      first
        .read()
        .agents.every(
          (agent) =>
            agent.x >= -25.5 &&
            agent.x < 25.5 &&
            agent.y >= -25.5 &&
            agent.y < 25.5,
        ),
    ).toBe(true);
  }
});

test("voting validates and commits the same materialized input", () => {
  const instance = voting.create({ width: 1, height: 1 });
  const votes = [0];
  let reads = 0;
  Object.defineProperty(votes, 0, { get: () => reads++ === 0 ? 0 : 2 });
  instance.setVotes(votes);
  expect(reads).toBe(1);
  expect(instance.read().cells[0]!.vote).toBe(0);
  expect(instance.read().counts).toEqual({ zeroVoteCount: 1, oneVoteCount: 0 });
});

test("grass recording preserves missing samples across mode interventions", () => {
  const instance = wolf.create({ initialSheepCount: 10, initialWolfCount: 0, sheepReproduce: 1 });
  instance.advance(2);
  expect(instance.read().history.every((point) => !point.grassAvailable)).toBe(true);
  instance.setRules({ mode: "sheep-wolves-grass" });
  expect(instance.read().history.every((point) => !point.grassAvailable)).toBe(true);
  instance.advance(1);
  expect(instance.read().history.at(-1)!.grassAvailable).toBe(true);
  instance.setRules({ mode: "sheep-wolves" });
  instance.advance(1);
  expect(instance.read().history.at(-1)!.grassAvailable).toBe(false);
  expect(instance.read().history.filter((point) => point.grassAvailable)).toHaveLength(1);
});

test("wealth equations retain cardinal tie order, fractional sharing floor and class boundaries", () => {
  expect(profitableHeading([4, 4, 4, 4])).toBe(0);
  expect(profitableHeading([1, 5, 5, 4])).toBe(90);
  expect(harvestedWealth(10, 5, 2)).toBe(12);
  expect(wealthClass(3, 9)).toBe("low");
  expect(wealthClass(6, 9)).toBe("middle");
  expect(wealthClass(7, 9)).toBe("high");
});

test("wealth rebirth preserves identities and population, with finite headless inequality", () => {
  const first = wealth.create({ personCount: 12, minLife: 1, maxLife: 1, seed: 9 });
  const second = wealth.create({ personCount: 12, minLife: 1, maxLife: 1, seed: 9 });
  const captured = first.read();
  const ids = captured.agents.map((agent) => agent.id);
  first.advance(3);
  second.advance(3);
  const state = first.read();
  expect(state.agents.map((agent) => agent.id)).toEqual(ids);
  expect(state.personCount).toBe(12);
  expect(state.agents.map((agent) => agent.wealth)).toEqual(
    second.read().agents.map((agent) => agent.wealth),
  );
  expect(state.randomState).toEqual(second.read().randomState);
  expect(state.classes.lowWealthPersonCount + state.classes.middleWealthPersonCount + state.classes.highWealthPersonCount).toBe(
    12,
  );
  expect(state.gini).toBeGreaterThanOrEqual(0);
  expect(state.gini).toBeLessThanOrEqual(1);
  expect(
    state.cells.every((cell) => cell.grain >= 0 && cell.grain <= cell.capacity),
  ).toBe(true);
  expect(state.history.map((point) => point.tick)).toEqual([0, 1, 2, 3]);
  expect(captured.tick).toBe(0);
  expect(captured.history.length).toBe(1);
  expect(() => first.setRules({ minLife: 10 })).toThrow();
  expect(first.read()).toEqual(state);
});

test("similarity is weighted by neighbor links, and threshold uses occupied neighbors only", () => {
  const model = create({ width: 7, height: 5, similarWanted: 60 });
  model.setResidents([
    { x: -2, y: 0, group: "blue" },
    { x: -1, y: 0, group: "blue" },
    { x: 0, y: 0, group: "blue" },
    { x: 1, y: 0, group: "orange" },
  ]);
  const state = model.read();
  expect(state.percentSimilar).toBe(100 * 4 / 6);
  expect(state.percentSimilar).not.toBe(62.5);
  expect(state.residents.map(({ happy }) => happy)).toEqual([true, true, false, false]);
  expect(state.counts.unhappyPersonCount).toBe(2);
});

test("Moore neighborhoods wrap across both edges and isolated residents are happy", () => {
  const model = create({ width: 5, height: 5, similarWanted: 100 });
  model.setResidents([
    { x: -2, y: -2, group: "blue" },
    { x: 2, y: 2, group: "blue" },
    { x: 0, y: 0, group: "orange" },
  ]);
  const state = model.read();
  expect(state.residents.map(({ similarNeighborCount, otherNeighborCount }) => [similarNeighborCount, otherNeighborCount]))
    .toEqual([[1, 0], [1, 0], [0, 0]]);
  expect(state.residents.every(({ happy }) => happy)).toBe(true);
  const rng = state.randomState;
  model.advance(100);
  expect(model.read().tick).toBe(0);
  expect(model.read().randomState).toEqual(rng);
});

test("full unhappy grid reports no-vacancy without moving or consuming RNG", () => {
  const model = create({ width: 3, height: 3, similarWanted: 100 });
  model.setResidents(Array.from({ length: 9 }, (_, index) => ({
    x: index % 3 - 1,
    y: Math.floor(index / 3) - 1,
    group: index % 2 === 0 ? "blue" as const : "orange" as const,
  })));
  const before = model.read();
  expect(before.stopReason).toBe("no-vacancy");
  expect(before.counts.unhappyPersonCount).toBe(9);
  model.advance(10);
  expect(model.read()).toEqual(before);
  model.setRules({ similarWanted: 0 });
  expect(model.read().stopReason).toBe("all-happy");
  expect(model.read().randomState).toEqual(before.randomState);
});

test("live threshold intervention restarts a stable state and records one sample per tick", () => {
  const model = create({ width: 5, height: 5, similarWanted: 0, seed: 123 });
  model.setResidents([{ x: 0, y: 0, group: "blue" }, { x: 1, y: 0, group: "orange" }]);
  expect(model.read().done).toBe(true);
  model.setRules({ similarWanted: 100 });
  expect(model.read().done).toBe(false);
  expect(model.read().history.length).toBe(1);
  model.advance();
  const state = model.read();
  expect(state.tick).toBe(1);
  expect(state.history.map(({ tick }) => tick)).toEqual([0, 1]);
  expect(state.history.at(-1)?.unhappyPersonCount).toBe(state.counts.unhappyPersonCount);
  model.setRules({ similarWanted: 0 });
  expect(model.read().history.map(({ tick }) => tick)).toEqual([0, 1]);
  expect(model.read().history.at(-1)?.unhappyPersonCount).toBe(0);
});

test("random-walk relocation is repeatable and keeps canonical identities and exclusive cells", () => {
  const first = create({ width: 7, height: 5, seed: 35, similarWanted: 100, density: 50 });
  const second = create({ width: 7, height: 5, seed: 35, similarWanted: 100, density: 50 });
  const initial = first.read();
  first.advance(8);
  second.advance(8);
  const state = first.read();
  expect(state.residents.map(({ id, group }) => [id, group]))
    .toEqual(initial.residents.map(({ id, group }) => [id, group]));
  expect(state.residents.map(({ x, y, group, happy }) => [x, y, group, happy]))
    .toEqual(second.read().residents.map(({ x, y, group, happy }) => [x, y, group, happy]));
  expect(state.randomState).toEqual(second.read().randomState);
  expect(new Set(state.residents.map(({ x, y }) => `${x},${y}`)).size).toBe(state.counts.personCount);
  expect(state.residents.every(({ x, y }) => Number.isInteger(x) && Number.isInteger(y))).toBe(true);
});

test("invalid interventions are atomic and repeated detached observations consume no RNG", () => {
  const model = create({ width: 4, height: 4 });
  model.setResidents([{ x: -0.5, y: 0.5, group: "blue" }]);
  const before = model.read();
  expect(before.percentSimilar).toBe(0);
  expect(before.percentUnhappy).toBe(0);
  const badInputs: unknown[] = [
    [{ x: 0, y: 0, group: "blue" }],
    [{ x: 99.5, y: 0.5, group: "blue" }],
    [{ x: -0.5, y: 0.5, group: "blue" }, { x: -0.5, y: 0.5, group: "orange" }],
    [{ x: -0.5, y: 0.5, group: "green" }],
    [{ x: -0.5, y: 0.5, get group() { throw new Error("not data"); } }],
    Array(1),
    null,
  ];
  for (const values of badInputs) {
    expect(() => model.setResidents(values as never)).toThrow();
    expect(model.read()).toEqual(before);
  }
  expect(() => model.setRules({ similarWanted: 101 })).toThrow();
  expect(() => model.setRules({ get similarWanted() { return 0; } })).toThrow();
  expect(() => model.setRules({ density: 50 } as never)).toThrow();
  expect(() => model.advance(1.5)).toThrow();
  expect(model.read()).toEqual(before);
  expect(Object.isFrozen(before.residents[0])).toBe(true);
  expect(Object.isFrozen(before.history[0])).toBe(true);
  model.setResidents([]);
  expect(model.read().randomState).toEqual(before.randomState);
  expect(model.read().done).toBe(true);
});
