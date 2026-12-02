import { test, expect, describe } from "bun:test";
import { Random } from "city-library";
import { create as partition } from "../../models/partition-permutation-distribution/model.ts";
import { create as centralLimit } from "../../models/central-limit-theorem/model.ts";
import { create as mandelbrot } from "../../models/mandelbrot/model.ts";
import { create as birthdays } from "../../models/birthdays/model.ts";
import { create as galton } from "../../models/galton-box/model.ts";
import { create as rabbits } from "../../models/binomial-rabbits/model.ts";
import { create as doors } from "../../models/three-doors/model.ts";
test("Diminishing partition sample space accepts every draw and no running total overshoots", () => {
  const m = partition({ targetTotal: 72, successCount: 100, seed: 13 });
  m.advance(10000);
  const s = m.read();
  expect(s.successCount).toBe(100);
  expect(s.addends.reduce((a, b) => a + b, 0)).toBe(7200);
  expect(s.current).toEqual([]);
});
test("CLT manual population adds one turtle per column click up to ceiling, without reset", () => {
  const m = centralLimit({ sampleSize: 1 });
  for (let i = 0; i < 40; i++) m.drawYourOwnPeople(-2, 1);
  expect(m.read().population).toBe(30);
  m.drawYourOwnPeople(1, -15);
  expect(m.read().population).toBe(30);
  m.advance(3);
  expect(m.read().means).toEqual([13, 13, 13]);
  expect(m.read().stdDevMeans).toBe(0);
  m.createPopulation();
  expect(m.read().tick).toBe(0);
  expect(m.read().sampleCount).toBe(0);
});
test("Mandelbrot only visits occupied patches and preserves c set at setup", () => {
  const empty = mandelbrot({ agentCount: 0 });
  empty.advance(4);
  expect(empty.read().tick).toBe(4);
  expect(empty.read().computedFieldCount).toBe(0);
  const m = mandelbrot({ agentCount: 1, seed: 17, throw: 0 });
  m.advance();
  let s = m.read();
  expect(s.iterationCount).toBe(1);
  expect(s.computedFieldCount).toBe(1);
  const p = s.fields.find((p) => p.counter > 0)!;
  expect(p.zReal).toBe(p.cReal);
  expect(p.zImaginary).toBe(p.cImaginary);
  m.setRules({ scaleFactor: 10 });
  m.advance(10);
  s = m.read();
  expect(s.setupScale).toBe(100);
  expect(
    s.fields.every((p) => p.cReal === p.x / 100 && p.cImaginary === p.y / 100),
  ).toBe(true);
  expect(
    s.agents.every(
      (t) => t.x >= -150.5 && t.x < 150.5 && t.y >= -150.5 && t.y < 150.5,
    ),
  ).toBe(true);
  m.hideAgents();
  expect(m.read().agents.every((t) => t.hidden)).toBe(true);
});

test("Canonical CLT reset deletes actual Agents and retains the canonical Grid", () => {
  const m = centralLimit({ sampleSize: 1 });
  expect(m.grid.fields).toHaveLength(961);
  expect(m.world.grids).toHaveLength(1);
  expect(Object.is(m.world.grids[0], m.grid)).toBe(true);
  m.drawYourOwnPeople(0, 0);
  const person = m.world.agents[0]!;
  const first = m.grid.fieldAt(person)!;
  expect(m.grid.agentsAt(first)).toEqual([person]);
  person.move({ to: { x: 2, y: 3 } });
  expect(m.grid.agentsAt(first)).toEqual([]);
  expect(m.grid.agentsAt(m.grid.fieldAt(person)!)).toEqual([person]);
  expect(m.read().people[0]!.x).toBe(2);
  m.advance(2);
  expect(m.world.tick.value).toBe(2);
  expect(m.read().means).toEqual([17, 17]);
  m.setup();
  expect(person.alive).toBe(false);
  expect(person.world).toBeUndefined();
  expect(m.world.agents).toHaveLength(0);
  expect(m.grid.agentsAt(m.grid.fieldAt({ x: 2, y: 3 })!)).toEqual([]);
  expect(m.world.tick.value).toBe(0);
  expect(m.world.grids).toHaveLength(1);
  expect(Object.is(m.world.grids[0], m.grid)).toBe(true);
  m.drawYourOwnPeople(0, 0);
  expect(m.world.agents[0]!.id).not.toBe(person.id);
  expect(m.read().people[0]!.id).toBe("0"); // Source/display label, not identity.
});

test("Canonical Mandelbrot eagerly initializes every Field and shares moving occupancy", () => {
  const m = mandelbrot({ agentCount: 2, throw: 0 });
  expect(m.grid.fields).toHaveLength(90601);
  expect(m.world.grids).toHaveLength(1);
  expect(Object.is(m.world.grids[0], m.grid)).toBe(true);
  expect(
    m.grid.fields.every(
      (p) =>
        p.grid === m.grid &&
        p.counter === 0 &&
        p.zReal === 0 &&
        p.zImaginary === 0 &&
        p.cReal === p.x / 100 &&
        p.cImaginary === p.y / 100,
    ),
  ).toBe(true);
  expect(m.world.agents).toHaveLength(2);
  expect(m.world.agents.every((t) => t.world === m.world)).toBe(true);
  const [first, second] = m.world.agents;
  first!.move({ to: { x: 0, y: 0 } });
  second!.move({ to: { x: 0, y: 0 } });
  const field = m.grid.fieldAt(first!)!;
  expect(m.grid.agentsAt(field)).toEqual([first!, second!]);
  first!.move({ to: { x: 1, y: 0 } });
  expect(m.grid.agentsAt(field)).toEqual([second!]);
  expect(m.grid.agentsAt(m.grid.fieldAt(first!)!)).toEqual([first!]);
  m.advance();
  expect(m.world.tick.value).toBe(1);
  expect(m.read().tick).toBe(1);
});

test("Mandelbrot hard-boundary jump rejects its destination before Agent mutation", () => {
  const m = mandelbrot({ agentCount: 1, throw: 10 });
  const agent = m.world.agents[0]!;
  agent.move({ to: { x: 149, y: 0 } });
  agent.rotate({ towards: { x: 150, y: 0 } });
  m.advance();
  expect(agent.x).toBeCloseTo(150, 10);
  expect(agent.y).toBeCloseTo(0, 10);
  expect(m.grid.agentsAt(m.grid.fieldAt(agent)!)).toEqual([agent]);
});

test("Mandelbrot preflight relocates at clipped and exact-positive-edge source endpoints", () => {
  for (const x of [150.4, 149.5]) {
    const m = mandelbrot({ agentCount: 1, throw: 0, seed: 17 });
    const agent = m.world.agents[0]!;
    agent.move({ to: { x, y: 0 } });
    agent.rotate({ towards: { x: x + 1, y: 0 } });
    const expected = Random.create({ seed: 17 });
    expected.state = m.read().randomState;
    const nextX = expected.number() * 301 - 150.5,
      nextY = expected.number() * 301 - 150.5;
    m.advance();
    expect(agent.x).toBe(nextX);
    expect(agent.y).toBe(nextY);
    expect(m.grid.agentsAt(m.grid.fieldAt(agent)!)).toEqual([agent]);
  }
});

test("Mandelbrot preflight rejects a negative epsilon escape without the former distance tolerance", () => {
  const m = mandelbrot({ agentCount: 1, throw: 0, seed: 17 });
  const agent = m.world.agents[0]!;
  agent.move({ to: { x: -149.50000000005, y: 0 } });
  agent.rotate({ towards: { x: -150.50000000005, y: 0 } });
  const expected = Random.create({ seed: 17 });
  expected.state = m.read().randomState;
  const nextX = expected.number() * 301 - 150.5;
  const nextY = expected.number() * 301 - 150.5;
  m.advance();
  expect(agent.x).toBe(nextX);
  expect(agent.y).toBe(nextY);
  expect(agent.x).not.toBe(-150.5);
  expect(m.grid.agentsAt(m.grid.fieldAt(agent)!)).toEqual([agent]);
  expect(m.world.tick.value).toBe(1);
});

test("Mandelbrot preflight accepts each exact negative endpoint without relocation draws", () => {
  for (const axis of ["x", "y"] as const) {
    const m = mandelbrot({ agentCount: 1, throw: 0, seed: 17 });
    const agent = m.world.agents[0]!;
    agent.move({
      to: axis === "x" ? { x: -149.5, y: 0 } : { x: 0, y: -149.5 },
    });
    agent.rotate({
      towards: axis === "x" ? { x: -150.5, y: 0 } : { x: 0, y: -150.5 },
    });
    const expected = Random.create({ seed: 17 });
    expected.state = m.read().randomState;
    // With one turtle, only wiggle draws: no shuffle draw or random relocation.
    expected.number();
    expected.number();
    m.advance();
    expect(agent[axis]).toBe(-150.5);
    expect(m.read().randomState).toEqual(expected.state);
    expect(m.grid.agentsAt(m.grid.fieldAt(agent)!)).toEqual([agent]);
    expect(m.world.tick.value).toBe(1);
  }
});

describe("first five source mechanisms", () => {
  test("Galton pile fills and discarded balls do not advance tick forever", () => {
    const m = galton({
      rowCount: 15,
      ballCount: 1000,
      chanceOfBouncingRight: 0,
      pileUp: true,
    });
    m.advance(10000);
    expect(m.read().full).toBe(true);
    expect(m.read().done).toBe(true);
    const tick = m.read().tick;
    m.advance();
    expect(m.read().tick).toBe(tick);
  });
});

describe("canonical public Agent/Grid/World composition", () => {

  test("Galton fields own pegs/counters and indexed occupancy follows public Agent movement/deletion", () => {
    const model = galton({ rowCount: 1, ballCount: 1 });
    expect(model.world.grids.some((grid) => Object.is(grid, model.grid))).toBe(
      true,
    );
    expect(model.grid.space.boundary).toEqual({ x: "hard", y: "hard" });
    expect(model.grid.fields).toHaveLength(35 * 61);
    expect(model.grid.fieldAt({ x: 0, y: 28 })?.color).toBe(45);
    expect(model.grid.fieldAt({ x: 2, y: 24 })?.counter).toBe(true);
    expect(model.grid.fieldAt({ x: 2, y: 24 })?.color).toBe(52);
    expect(model.grid.fieldAt({ x: 18, y: 0 })).toBeUndefined();
    model.advance();
    const ball = model.world.agents[0]!;
    expect(ball.world).toBe(model.world);
    const previous = model.grid.fieldAt(ball)!;
    expect(model.grid.agentsAt(previous)).toContain(ball);
    expect(model.read().particles[0]!.id).not.toBe(ball.id);
    const before = model.read();
    ball.move({ to: { x: 1, y: 10 } });
    const current = model.grid.fieldAt(ball)!;
    expect(current).not.toBe(previous);
    expect(model.grid.agentsAt(previous)).not.toContain(ball);
    expect(model.grid.agentsAt(current)).toEqual([ball]);
    expect(model.read().particles[0]!.x).toBe(ball.x);
    expect(model.read().particles[0]!.y).toBe(ball.y);
    expect(before.particles[0]!.y).toBe(29);
    expect(model.world.tick.value).toBe(1); // Movement is not a second clock.
    const counter = model.grid.fieldAt({ x: 2, y: 24 })!;
    counter.count = 7;
    expect(model.read().counters.find((field) => field.x === 2)?.count).toBe(7);
    ball.delete();
    expect(model.world.agents).toHaveLength(0);
    expect(model.grid.agentsAt(current)).toHaveLength(0);
    expect(model.read().particles).toHaveLength(0);
  });

  test("Rabbits use Agent.move wrapping and Grid occupancy while displacement remains unwrapped", () => {
    const model = rabbits({
      rabbitCount: 2,
      hopCount: 10,
      hop1: 5,
      ratio1: 1,
      ratio2: 0,
    });
    const population = model.world.agents;
    expect(population).toHaveLength(2);
    expect(model.world.grids.some((grid) => Object.is(grid, model.grid))).toBe(
      true,
    );
    expect(model.world.space?.boundary).toEqual({ x: "wrap", y: "hard" });
    model.advance(10);
    expect(model.world.agents).toEqual(population);
    for (const agent of population) {
      expect(agent.world).toBe(model.world);
      expect(agent.x).toBe(5); // 50 displacement, width 45.
      expect(agent.y).toBe(-22); // Original y=0 mapped to centered world.
      expect(model.grid.agentsAt(model.grid.fieldAt(agent)!)).toContain(agent);
      const dto = model
        .read()
        .rabbits.find(
          (rabbit) => "displayId" in agent && rabbit.id === agent.displayId,
        )!;
      expect(dto.total).toBe(50);
      expect(dto.x).toBe(agent.x);
      expect(dto.y).toBe(agent.y + 22);
      expect(dto.id).not.toBe(agent.id);
    }
    const bottom = model.grid.fieldAt({ x: 5, y: -22 })!;
    expect(bottom.agentQuant).toBe(2);
    expect(model.grid.agentsAt(bottom)).toHaveLength(2);
    expect(model.read().distribution).toEqual([{ x: 5, count: 2 }]);
    const before = model.read();
    population[0]!.move({ by: { x: 45 } });
    expect(population[0]!.x).toBe(5);
    expect(model.read()).toEqual(before);
    expect(model.read().tick).toBe(model.world.tick.value);
  });

  test("Three Doors racers retain canonical identity, use world movement, and share exactly one Tick", () => {
    const model = doors({ contestantCount: 20, seed: 17 });
    const population = model.world.agents;
    const before = model.read();
    expect(population).toHaveLength(20);
    expect(model.world.space?.boundary).toEqual({ x: "wrap", y: "hard" });
    model.advance();
    expect(model.world.agents).toEqual(population);
    expect(model.world.tick.value).toBe(1);
    for (const agent of population) {
      expect(agent.world).toBe(model.world);
      const dto = model
        .read()
        .racers.find(
          (racer) => "displayId" in agent && racer.id === agent.displayId,
        )!;
      expect(dto.x).toBe(agent.x);
      expect(dto.y).toBe(agent.y);
      expect(dto.id).not.toBe(agent.id);
      expect(dto.y).toBe(-35 + dto.winCount);
    }
    expect(before.racers.every((racer) => racer.y === -35)).toBe(true);
    const first = population[0]!;
    const x = first.x;
    first.move({ by: { x: 71 } });
    expect(first.x).toBeCloseTo(x, 10);
    expect(model.world.tick.value).toBe(1);
    model.advance(1000);
    expect(model.read().done).toBe(true);
    expect(model.read().tick).toBe(model.world.tick.value);
    expect(population.some((agent) => agent.y === 35)).toBe(true);
  });

  test("canonical IDs differ across replay instances while display DTOs remain deterministic", () => {
    for (const make of [birthdays, galton, rabbits, doors]) {
      const a = make({ seed: 17 });
      const b = make({ seed: 17 });
      a.advance();
      b.advance();
      expect(a.read()).toEqual(b.read());
      expect(a.world.agents.length).toBeGreaterThan(0);
      expect(a.world.agents[0]!.id).not.toBe(b.world.agents[0]!.id);
      expect(a.world.agents.every((agent) => agent.world === a.world)).toBe(
        true,
      );
      expect(b.world.agents.every((agent) => agent.world === b.world)).toBe(
        true,
      );
      expect(Reflect.set(a, "world", b.world)).toBe(false);
    }
  });
});
