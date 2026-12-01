import { describe, expect, test } from "bun:test";
import { create as ants } from "../models/ants/model.ts";
import { create as termites } from "../models/termites/model.ts";
import { create as createChloroplasts } from "../models/chloroplasts-and-food/model.ts";
import { create as createSlime } from "../models/slime/model.ts";
import { create as createFur } from "../models/fur/model.ts";
import { create as createHoneycomb } from "../models/honeycomb/model.ts";
import { create as createBlood } from "../models/blood-sugar-regulation/model.ts";
import { create as autumn } from "../models/autumn/model.ts";
import { create as membrane } from "../models/membrane-formation/model.ts";
import { create as sunflower } from "../models/sunflower-emergent/model.ts";
import { create as tumor } from "../models/tumor/model.ts";
import { create as muscle } from "../models/muscle-development/model.ts";
import { Agent } from "city-library";
import { create as heatbugs } from "../models/heatbugs/model.ts";
import { create as flocking, headingDifference, averageHeadingTowardsFlockmates } from "../models/flocking/model.ts";
import { create as fireflies } from "../models/fireflies/model.ts";
import { create as plants } from "../models/invasive-plants/model.ts";
import { create as birth } from "../models/simple-birth-rates/model.ts";
import { create as daisy } from "../models/daisyworld/model.ts";
import { create as shepherds } from "../models/shepherds/model.ts";
import { create as rabbits } from "../models/rabbits-grass-weeds/model.ts";

describe("biological regulation and pattern mechanisms", () => {
  test("Slime deposits twice the agent count before evaporation", () => {
    const model = createSlime({ agentCount: 3, seed: 7 });
    model.advance();
    expect(model.read().chemicalTotal).toBeCloseTo(5.4, 9);
    model.advance();
    expect(model.read().chemicalTotal).toBeCloseTo(10.26, 9);
  });

  test("Honeycomb's diffusion cadence starts at preincrement tick zero", () => {
    const model = createHoneycomb({ beeCount: 1, seed: 1 });
    model.advance();
    expect(model.read().chemicalTotal).toBeCloseTo(1.8, 10);
    model.advance(9);
    expect(model.read().chemicalTotal).toBeCloseTo(19.8, 10);
    model.advance();
    expect(model.read().chemicalTotal).toBeCloseTo(19.62, 10);
    const before = model.read();
    model.hideBees();
    expect(model.read().agents.every((agent) => agent.hidden)).toBe(true);
    expect(model.read().tick).toBe(before.tick);
    expect(model.read().chemicalTotal).toBe(before.chemicalTotal);
    model.showBees();
    expect(model.read().agents.every((agent) => !agent.hidden)).toBe(true);
  });

  test("Fur ties retain the previously staged color", () => {
    // The radius-one ellipse has five cells. The radius-two ring has eight.
    const ratio = 5 / 8;
    const skin = createFur({
      initialDensity: 100, innerRadiusX: 1, innerRadiusY: 1,
      outerRadiusX: 2, outerRadiusY: 2, ratio,
    });
    expect(skin.read().whiteCount).toBe(3721);
    skin.advance();
    expect(skin.read().whiteCount).toBe(0);
    skin.setParameters({ ratio: 0 });
    skin.restart();
    skin.advance();
    skin.setParameters({ ratio });
    skin.advance();
    expect(skin.read().whiteCount).toBe(3721);
  });

  test("Chloroplast water enters at the left boundary with one directed flow edge per molecule", () => {
    const cell = createChloroplasts({
      seed: 1, initialChloroplastCount: 1, initialCarbonDioxideCount: 6,
      intensityOfLight: 0, waterflowThroughLeaf: 50,
    });
    cell.advance(30);
    const state = cell.read();
    const water = state.agents.filter(agent => agent.group === "water");
    expect(water.length).toBeGreaterThan(0);
    expect(water.every(agent => agent.x < -10.5)).toBe(true);
    expect(state.flowEdges.length).toBe(water.length);
    expect(state.atpSites).toHaveLength(6);
    expect(state).toMatchObject({ oxygenCount: 0, producedGlucoseCount: 0, carbonDioxideCount: 6, tick: 30 });
  });

  test("Blood Sugar rounds each meal addition to 412 and metabolizes 100 without advancing time", () => {
    const body = createBlood({ seed: 1, metabolicRate: 100 });
    const initial = body.read();
    expect(initial).toMatchObject({ glucoseCount: 4356, insulinCount: 363, glucagonCount: 363 });
    expect(initial.liverCells).toHaveLength(792);
    expect(initial.pancreaticCells).toHaveLength(297);
    expect(initial.liverCells.every(cell => Number.isInteger(cell.glucoseStore) && cell.glucoseStore >= 0)).toBe(true);

    body.eat();
    body.eat();
    body.addGlucose();
    body.updateTotalGlucose();
    expect(body.read()).toMatchObject({ totalGlucose: initial.totalGlucose + 412, eatTime: 33, tick: 0 });
    body.metabolizeGlucose();
    body.updateTotalGlucose();
    expect(body.read().totalGlucose).toBe(initial.totalGlucose + 312);
  });
});

describe("Selected biology source procedures", () => {
  test("Autumn setup converts sugar before the first tick; cold water procedure returns only locally", () => {
    const tree = autumn({
      leafCount: 4,
      temperature: 5,
      startSugarStddev: 0,
      rainIntensity: 0,
      windFactor: 0,
      sunIntensity: 0,
    });
    const before = tree.read();
    expect(
      before.leaves.every(
        (leaf) => leaf.sugarLevel === 49 && leaf.anthocyanin === 1,
      ),
    ).toBe(true);
    tree.advance();
    const after = tree.read();
    expect(after.tick).toBe(1);
    expect(
      after.leaves.every(
        (leaf) => leaf.sugarLevel === 47.5 && leaf.anthocyanin === 2,
      ),
    ).toBe(true);
    for (const leaf of after.leaves) {
      const previous = before.leaves.find(
        (candidate) => candidate.id === leaf.id,
      )!;
      expect(leaf.chlorophyll).toBe(previous.chlorophyll - 5);
      expect(leaf.waterLevel).toBe(previous.waterLevel - 1);
    }
  });

  test("Membrane uses one distinct water partner for each lipid and conserves membership", () => {
    const solution = membrane({ seed: 4, waterCount: 0, lipidCount: 8 });
    const setup = solution.read();
    expect(setup.agents.length).toBe(16);
    expect(setup.edges.length).toBe(8);
    expect(new Set(setup.edges.map((edge) => edge.waterId)).size).toBe(8);
    for (const edge of setup.edges) {
      const oil = setup.agents.find((agent) => agent.id === edge.oilId)!;
      const water = setup.agents.find((agent) => agent.id === edge.waterId)!;
      expect(oil.group).toBe("oil");
      expect(water.group).toBe("water");
      expect(water.hydrophilic).toBe(true);
    }
    solution.advance(4);
    expect(solution.read().agents.length).toBe(16);
    expect(solution.read().edges.map((edge) => edge.waterId)).toEqual(
      setup.edges.map((edge) => edge.waterId),
    );
  });

  test("Membrane self-inclusive hydrophobic isolation equals one for an isolated one-lipid oil", () => {
    const solution = membrane({ waterCount: 0, lipidCount: 1 });
    expect(solution.read().hydrophobicIsolation).toBe(1);
    solution.setParameters({
      waterWaterForce: 0,
      waterOilForce: 0,
      tooCloseForce: 0,
      randomForce: 0,
    });
    solution.advance();
    expect(solution.read().hydrophobicIsolation).toBe(1);
  });

  test("Sunflower setup tick is one and live ring distance affects only new placements", () => {
    const flower = sunflower({ ringDist: 1, fixedTemps: false });
    const first = flower.read().particles[0]!;
    expect(flower.read().tick).toBe(1);
    flower.setParameters({
      ringDist: 0.5,
      particleSize: 2.5,
      showTemps: false,
    });
    flower.advance();
    expect(flower.read().particles[0]).toEqual(first);
    expect(flower.read().particles[1]!.size).toBe(2.5);
    expect(flower.read().temporaryParticleCount).toBe(30);
    expect(flower.read().temporaryParticles).toEqual([]);
  });

  test("Sunflower uses 360 fixed candidates and stops before the outer ring", () => {
    const flower = sunflower({ ringDist: 1, fixedTemps: true });
    flower.advance();
    expect(flower.read().temporaryParticles).toHaveLength(360);
    for (let added = 0; added < 77; added++) flower.createParticle(1, false);
    flower.advance();
    const state = flower.read();
    expect(state.particles).toHaveLength(79);
    expect(state.tick).toBe(2);
    expect(state.stopped).toBe(true);
  });

  test("Tumor hatches have source age zero and are not activated in their birth phase", () => {
    const growth = tumor({ leaveTrail: false });
    growth.advance();
    expect(growth.read().cells.length).toBe(4);
    expect(
      growth
        .read()
        .cells.filter((cell) => cell.stem)
        .every((cell) => cell.age === 1),
    ).toBe(true);
    expect(
      growth
        .read()
        .cells.filter((cell) => !cell.stem)
        .every((cell) => cell.age === 0),
    ).toBe(true);
    growth.advance();
    expect(growth.read().cells.length).toBe(8);
  });

  test("Muscle all-slow fibers have max four; hormone bounds and mass remain exact", () => {
    const tissue = muscle({
      slowTwitchFiberPercent: 100,
      lift: true,
      hoursOfSleep: 0,
      daysBetweenWorkouts: 1,
    });
    tissue.advance(40);
    const current = tissue.read();
    expect(current.fibers.length).toBe(289);
    expect(
      current.fibers.every(
        (fiber) =>
          fiber.maxSize === 4 && fiber.fiberSize >= 1 && fiber.fiberSize <= 4,
      ),
    ).toBe(true);
    expect(
      current.cells.every(
        (cell) =>
          cell.anabolicHormone >= 50 &&
          cell.anabolicHormone <= 200 &&
          cell.catabolicHormone >= 52 &&
          cell.catabolicHormone <= 250,
      ),
    ).toBe(true);
    expect(current.muscleMass).toBeCloseTo(
      current.fibers.reduce((sum, fiber) => sum + fiber.fiberSize, 0),
      10,
    );
  });
});

describe("selected ecology collective source mechanisms", () => {
  test("Heatbugs conserve diffusion quantity before evaporation and sequential emissions", () => {
    const model = heatbugs({ bugCount: 20, seed: 4 });
    const initial = model.read();
    expect(initial.cells).toHaveLength(10000);
    expect(
      initial.bugs.every(
        (b) =>
          b.idealTemp >= 10 &&
          b.idealTemp < 40 &&
          b.outputHeat >= 5 &&
          b.outputHeat < 25,
      ),
    ).toBe(true);
    model.advance();
    const sum = model.read().cells.reduce((s, c) => s + c.temp, 0);
    const output = initial.bugs.reduce((s, b) => s + b.outputHeat, 0);
    expect(sum).toBeCloseTo(output, 10);
    model.advance();
    expect(model.read().cells.reduce((s, c) => s + c.temp, 0)).toBeCloseTo(
      output * 1.99,
      9,
    );
    expect(new Set(model.read().bugs.map((b) => `${b.x},${b.y}`)).size).toBe(
      20,
    );
    model.deepFreeze();
    expect(model.read().cells.every((c) => c.temp === 0)).toBe(true);
    expect(model.read().tick).toBe(2);
    model.heatUp();
    expect(model.read().cells.every((c) => c.temp === 25)).toBe(true);
    expect(heatbugs({ bugCount: 0 }).read().done).toBe(true);
  });
  test("Flocking no perception preserves headings and toroidal population", () => {
    expect(headingDifference(1, 359)).toBe(2);
    expect(headingDifference(359, 1)).toBe(-2);
    expect(headingDifference(180, 0)).toBe(180);
    expect(() =>
      averageHeadingTowardsFlockmates(Agent.create(), [Agent.create()]),
    ).toThrow(RangeError);
    const model = flocking({ birdCount: 5, vision: 0, seed: 8 });
    const headings = model.read().birds.map((b) => b.heading);
    model.advance(10);
    expect(model.read().birds.map((b) => b.heading)).toEqual(headings);
    expect(
      model
        .read()
        .birds.every(
          (b) => b.x >= -35.5 && b.x < 35.5 && b.y >= -35.5 && b.y < 35.5,
        ),
    ).toBe(true);
    expect(() => model.setRules({ vision: 11 })).toThrow(RangeError);
    expect(model.read().parameters.vision).toBe(0);
  });
  test("Firefly strategy fields are captured at setup; cycle equality is live", () => {
    const delay = fireflies({
      fireflyCount: 1,
      cycleLength: 10,
      strategy: "delay",
      flashCountToReset: 3,
    });
    expect(delay.read().fireflies[0]!.window).toBe(-1);
    expect(delay.read().fireflies[0]!.resetLevel).toBe(1);
    const advance = fireflies({
      fireflyCount: 1,
      cycleLength: 10,
      strategy: "advance",
      flashCountToReset: 3,
    });
    expect(advance.read().fireflies[0]!.window).toBe(2);
    expect(advance.read().fireflies[0]!.resetLevel).toBe(0);
    const before = advance.read().fireflies[0]!.clock;
    advance.advance(10);
    expect(advance.read().fireflies[0]!.clock).toBe(before);
    advance.setRules({ strategy: "delay", flashLength: 4 });
    expect(advance.read().fireflies[0]!.threshold).toBe(1);
    expect(advance.read().fireflies[0]!.resetLevel).toBe(0);
    const empty = fireflies({ fireflyCount: 0 });
    empty.advance(3);
    expect(empty.read().tick).toBe(3);
  });
  test("Invasion germinates old seeds before generation and blocks edge crossing", () => {
    const model = plants({
      initialDensity: 0,
      initialResistanceShape: "none",
      weedKillerRate: 0,
      seedProductionRate: 1,
      spreadDistance: 0,
      seed: 12,
    });
    model.paint(0, 0, "infestation", 20);
    model.advance();
    const offspring = model.read().seeds.length;
    expect(offspring).toBeGreaterThan(0);
    expect(model.read().aggregateInfestation).toBe(20);
    model.advance();
    expect(model.read().aggregateInfestation).toBe(20 + offspring);
    const blocked = plants({
      initialDensity: 0,
      initialResistanceShape: "none",
      weedKillerRate: 0,
      seedProductionRate: 1,
      spreadDistance: 10,
      seed: 12,
    });
    blocked.paint(16, 0, "infestation", 100);
    blocked.advance();
    expect(
      blocked
        .read()
        .seeds.every(
          (s) => s.x >= -16.5 && s.x < 16.5 && s.y >= -16.5 && s.y < 16.5,
        ),
    ).toBe(true);
    expect(blocked.read().seeds.some((s) => s.x === 16 && s.y === 0)).toBe(
      true,
    );
    const partial = plants({
      initialDensity: 0,
      initialResistanceShape: "none",
      weedKillerRate: 0,
      seedProductionRate: 1,
      spreadDistance: 10,
      seed: 12,
    });
    partial.paint(14, 0, "infestation", 100);
    partial.advance();
    // Blocked forward retains completed unit strides. Continuous sampled
    // full distances have fractional length; positive integer lengths identify
    // partial progress rather than whole-endpoint rejection.
    expect(
      partial.read().seeds.some((seed) => {
        const moved = Math.hypot(seed.x - 14, seed.y);
        return moved > 0.5 && Math.abs(moved - Math.round(moved)) < 1e-10;
      }),
    ).toBe(true);
  });
});

test("birth source odd-capacity split, empty go and experiment restart", () => {
  const m = birth({ carryingCapacity: 1, redFertility: 0, blueFertility: 0 });
  expect(m.read().blueCount).toBe(1);
  m.advance(4);
  expect(m.read().tick).toBe(4);
  m.advanceUntilRestart();
  expect(m.read().tick).toBe(0);
  expect(m.read().output).toEqual(["red extinct after 5 generations"]);
  expect(m.read().blueCount).toBe(1);
});
test("birth mortality is independent sampling rather than exact culling", () => {
  const sizes = new Set<number>();
  for (let seed = 1; seed <= 10; seed++) {
    const m = birth({ carryingCapacity: 20, seed });
    m.advance();
    sizes.add(m.read().redCount + m.read().blueCount);
  }
  expect(sizes.size).toBeGreaterThan(1);
});
test("daisy source setup counts and captured albedo; interventions preserve tick", () => {
  const m = daisy();
  expect(m.read().blackCount).toBe(168);
  expect(m.read().whiteCount).toBe(168);
  const b = m.read().daisies.find((a) => a.kind === "black")!;
  m.setRules({ albedoBlacks: 0.9 });
  expect(m.read().daisies.find((a) => a.id === b.id)!.albedo).toBe(0.25);
  m.removeAllDaisies();
  m.paint(0, 0, "add-black");
  expect(m.read().daisies[0]!.albedo).toBe(0.9);
  expect(m.read().tick).toBe(0);
  m.paint(0, 0, "add-white");
  expect(m.read().whiteCount).toBe(0);
  m.paint(0, 0, "remove");
  expect(m.read().blackCount).toBe(0);
});
test("Ants leave the nest in source activation order", () => {
  const colony = ants({ antCount: 2, seed: 9 });
  colony.advance();
  expect(colony.read().ants.map(({ x, y }) => [x, y])).toEqual([[0, 0], [0, 0]]);
  colony.advance();
  const [departed, waiting] = colony.read().ants;
  expect(Math.hypot(departed!.x, departed!.y)).toBeCloseTo(1, 12);
  expect([waiting!.x, waiting!.y]).toEqual([0, 0]);
});

test("A termite pickup transfers one wood chip without adding a clock tick", () => {
  const colony = termites({ termiteCount: 1, density: 100, seed: 10 });
  const initialChips = colony.read().chipCount;
  colony.advance();
  expect(colony.read()).toMatchObject({
    chipCount: initialChips - 1, carryingCount: 1, tick: null, work: 1,
  });
});

test("Shepherds publish efficiency only at the 50-tick checkpoint", () => {
  const herd = shepherds({ seed: 4, sheepCount: 6, shepherdCount: 2 });
  herd.advance(49);
  const before = herd.read();
  expect(before.history.map(point => point.tick)).toEqual([0]);
  herd.advance();
  const after = herd.read();
  expect(after.history.map(point => point.tick)).toEqual([0, 50]);
  expect(after.sheep.map(sheep => sheep.id)).toEqual(before.sheep.map(sheep => sheep.id));
  expect(after.shepherds).toHaveLength(2);
});

test("rabbits stop before growth when extinct and die only below zero", () => {
  const empty = rabbits({ rabbitCount: 0 });
  empty.advance(10);
  expect(empty.read().tick).toBe(0);
  const m = rabbits({ rabbitCount: 3, grassGrowRate: 0, weedsGrowRate: 0, seed: 4 });
  m.advance(30);
  expect(m.read().rabbits.length).toBe(0);
  expect(m.read().tick).toBeLessThanOrEqual(19);
});
test("rabbits use per-thousand growth and grass overwrites new weeds", () => {
  const m = rabbits({
    rabbitCount: 0,
    grassGrowRate: 20,
    weedsGrowRate: 20,
    seed: 99,
  });
  const s = m.read();
  expect(s.cells.filter((c) => c.cover === "grass").length).toBeGreaterThan(0);
  expect(s.cells.filter((c) => c.cover === "grass").length).toBeLessThan(100);
  expect(s.history[0]!.grassFieldCount).toBe(
    s.cells.filter((c) => c.cover === "grass").length / 4,
  );
});
