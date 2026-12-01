import { describe, expect, test } from "bun:test";
import { create as grid } from "../../models/traffic-grid/model.ts";
import { create as goal } from "../../models/traffic-grid-goal/model.ts";
import { create as taxi, inputs, type DemandKey, type TaxiParameters } from "../../models/taxi-cabs/model.ts";
import { Random } from "city-library";
import { create as awareness } from "../../models/urban-suite-awareness/model.ts";
import { create as pollution } from "../../models/urban-suite-pollution/model.ts";
import { create as recycling } from "../../models/urban-suite-recycling/model.ts";
import { create as economic } from "../../models/urban-suite-economic-disparity/model.ts";
import { create as structureTwo } from "../../models/urban-suite-structure-from-randomness-2/model.ts";
import {
create,TijuanaRuntimeError,
type TijuanaAgentInput,
type BoundaryCode
} from "../../models/urban-suite-tijuana-bordertowns/model.ts";
import { field, globals, scene, service, thirdBuilder } from ".././public-contracts/selected-tijuana/scenario.ts";

{
  function noDemand(): Partial<TaxiParameters> {
    return Object.fromEntries(
      Object.keys(inputs)
        .filter((key) => key.startsWith("prob-"))
        .map((key) => [key, 0]),
    );
  }

  describe("selected city traffic public contracts", () => {

    test("taxi exposes45 independent demand inputs and exact source defaults", () => {
      const demandKeys = Object.keys(inputs).filter((key) =>
        key.startsWith("prob-"),
      ) as DemandKey[];
      expect(demandKeys.length).toBe(45);
      expect(inputs["prob-res-cbd-AM"].default).toBe(1);
      expect(inputs["prob-cbd-cbd-MD"].default).toBe(0.97);
      const model = taxi({ taxicabCount: 4, ...noDemand() });
      const initial = model.snapshot();
      expect(initial.passengers.length).toBe(0);
      expect(
        initial.cabs.every((cab) => cab.totalTripCount === 0 && cab.vacancy),
      ).toBe(true);
      model.step(100);
      expect(model.snapshot().passengers.length).toBe(0);
      expect(
        model
          .snapshot()
          .cabs.every(
            (cab) =>
              cab.businessDistanceMiles === 0 &&
              cab.totalDistanceMiles === cab.deadheadDistanceMiles,
          ),
      ).toBe(true);
    });

    test("source zero-length green control raises an explicit error without completing tick", () => {
      const model = taxi({ lengthOfGreenLight: 0 });
      expect(() => model.step()).toThrow("Green-light duration must be greater than zero.");
      expect(model.snapshot().tick).toBe(0);
    });

    test("setup-only controls reject live mutation without changing state", () => {
      const model = grid({ carCount: 1 });
      expect(() => model.setParameters({ carCount: 2 })).toThrow("setup-only");
      expect(model.snapshot().parameters.carCount).toBe(1);
      const service = taxi({ taxicabCount: 1 });
      expect(() => service.setParameters({ taxicabCount: 2 })).toThrow(
        "setup-only",
      );
      expect(service.snapshot().parameters.taxicabCount).toBe(1);
    });
  });

  test("Goal applies both source adjacency checks instead of an else-if destination toggle", () => {
    const model = goal({ carCount: 1 });
    const commuter = model.cars()[0]!;
    const junction = model.intersections.find(
      (field) => field.x > -10 && field.x < 10 && field.y > -10 && field.y < 10,
    )!;
    commuter.move({ to: junction });
    commuter.house = model.grid.fieldAt({ x: junction.x - 1, y: junction.y })!;
    commuter.work = model.grid.fieldAt({ x: junction.x + 1, y: junction.y })!;
    commuter.goal = commuter.house;

    const destination = model.nextField(commuter);

    expect(commuter.goal).toBe(commuter.house);
    expect(model.grid.neighbors(junction, { neighborhood: "moore" })).toContain(
      destination,
    );
    expect(["#ffffff", "#e33131", "#30b949"]).toContain(destination.color);
    expect(model.snapshot().tick).toBe(0);
  });

  test("explicit Grid and Goal compositions retain separate canonical state and caller-owned clocks", () => {
    const plain = grid({ seed: 4, carCount: 4 });
    const commuters = goal({ seed: 4, carCount: 4 });
    const goalBefore = commuters.snapshot();
    const canonicalRoad = plain.roads[0]!;
    expect(plain.grid.fields).toContain(canonicalRoad);
    expect(commuters.grid.fields).not.toContain(canonicalRoad);
    expect(plain.world.agents[0]).toBe(plain.cars()[0]);
    expect(commuters.world.agents[0]).toBe(commuters.cars()[0]);

    plain.setParameters({ power: false });
    plain.changeLight();
    plain.step(3);

    expect(commuters.snapshot()).toEqual(goalBefore);
    expect(plain.snapshot().tick).toBe(3);
    expect(commuters.snapshot().tick).toBe(0);
    expect(
      plain
        .snapshot()
        .cars.every(
          (car) =>
            car.houseId === null && car.workId === null && car.goalId === null,
        ),
    ).toBe(true);
    expect(
      commuters
        .cars()
        .every(
          (car) =>
            commuters.grid.fields.includes(car.house!) &&
            commuters.grid.fields.includes(car.work!),
        ),
    ).toBe(true);
  });
}

test("Pollution deaths still allow planting and final-tick cleanup, then preflight freezes everything", () => {
  // Seed2149: third draw .2414, so use seed13's third .07059 for planting
  // after birth is skipped because the parent health has already expired.
  const model = pollution({ seed: 13, initialPersonCount: 0, powerPlantCount: 0, plantingRate: 0.1 });
  model.setPeople([{ x: 0, y: 0, heading: 0, health: 0.1 }]);
  model.setEnvironment(model.read().cells.map(() => ({ pollution: 0.5, powerPlant: false })));
  model.advance();
  expect(model.read().counts).toEqual({ personCount: 0, treeCount: 1, powerPlantCount: 0 });
  expect(model.read().trees[0]!.health).toBe(4.9);
  expect(model.read().tick).toBe(1);
  const final = model.read();
  model.advance(20);
  expect(model.read()).toEqual(final);
});

test("Recycling zero regeneration still consumes source trials and empty populations keep ticking", () => {
  const model = recycling({ seed: 183, recyclerCount: 0, wastefulCount: 0, resourceRegeneration: 0 });
  model.setResources(model.read().cells.map(field => field.x === 0 && field.y === 0 ? "recycled" : "new"));
  model.advance();
  const stream = Random.create({ seed: 183 }); stream.number();
  expect(model.read().randomState).toEqual(stream.state);
  expect(model.read().landPercentages.recycled).toBeCloseTo(100 / 1225, 12);
  expect(model.read().tick).toBe(1);
  expect(model.read().done).toBe(false);
});

test("Urban models isolate pure detached observations and retain setup plus the latest1000 ticks", () => {
  for (const model of [awareness({ personCount: 0, centerCount: 0 }), recycling({ recyclerCount: 0, wastefulCount: 0 })]) {
    const before = model.read();
    expect(model.read()).toEqual(before);
    expect(Object.isFrozen(before.cells[0])).toBe(true);
    model.advance(1002);
    expect(before.tick).toBe(0);
    expect(model.read().history.length).toBe(1001);
    expect(model.read().history[0]!.tick).toBe(0);
    expect(model.read().history[1]!.tick).toBe(3);
    expect(model.read().history.at(-1)!.tick).toBe(1002);
  }
});

test("Urban fixtures and live updates reject malformed data atomically without running accessors", () => {
  const a = awareness(), p = pollution(), r = recycling();
  let invoked = false;
  const getter = Object.defineProperty({}, "nonUsageLimit", { enumerable: true, get() { invoked = true; return 5; } });
  const mutations = [
    () => a.setRules(getter),
    () => a.setPeople([{ x: 0, y: 0, heading: 0, awareness: 5 }, { x: 0, y: 19, heading: 0, awareness: 5 }]),
    () => a.setCenters([{ x: 0, y: 0.5, kind: "original", nonUsage: 0 }, { x: 0, y: 0.5, kind: "created", nonUsage: 0 }]),
    () => p.setTrees([{ x: 0, y: 0, heading: 0, health: 5 }, { x: 0, y: Infinity, heading: 0, health: 5 }]),
    () => p.setEnvironment(Array.from({ length: 4473 }, () => ({ pollution: Number.MAX_VALUE, powerPlant: false }))),
    () => r.setPeople([{ kind: "recycler", x: 0.5, y: 0, heading: 0, energy: 5 }]),
    () => r.setResources(new Array(1225)),
    () => r.setRules({ maxStoredEnergy: 11 }),
    () => r.advance(-1),
  ];
  for (const mutate of mutations) {
    const before = [a.read(), p.read(), r.read()];
    expect(mutate).toThrow();
    expect([a.read(), p.read(), r.read()]).toEqual(before);
  }
  expect(invoked).toBe(false);
});

{
  describe("Urban Suite Economic Disparity public composition", () => {
    test("views preserve scientific land/RNG/time; equal utility range uses native dark bound", () => {
      const model = economic({ poorPricePriority: 1, richQualityPriority: 1 });
      model.setLand(model.read().cells.map(() => ({ price: 40, quality: 40 })));
      const before = model.read();
      for (const mode of ["price", "dist", "poor-utility", "rich-utility", "quality"] as const) {
        model.setViewMode(mode); const after = model.read();
        expect(after.tick).toBe(before.tick); expect(after.randomState).toEqual(before.randomState);
        expect(after.cells.map(cell => [cell.price, cell.quality, cell.sdDistance])).toEqual(before.cells.map(cell => [cell.price, cell.quality, cell.sdDistance]));
        if (mode === "poor-utility") expect(after.cells.every(cell => cell.colorNumber === 90)).toBe(true);
        if (mode === "rich-utility") expect(after.cells.every(cell => cell.colorNumber === 130)).toBe(true);
      }
    });
  });
}

{
  test("Structure2 distinguishes current strict threshold counts, sticky marks and plot units", () => {
    const model = structureTwo({ threshold: 0 });
    expect(model.read().counts.currentAboveThreshold).toBeGreaterThan(0);
    expect(model.read().counts.activated).toBe(0);
    model.setPotentials(model.read().cells.map(() => 5));
    model.setRules({ threshold: 5 });
    expect(model.read().counts.currentAboveThreshold).toBe(0);
    expect(model.read().meanPotential).toBe(5);
    expect(model.read().meanPotentialTimesTen).toBe(50);
    model.setPotentials(model.read().cells.map(() => 12));
    model.setRules({ threshold: 10 });
    model.advance();
    expect(model.read().counts).toEqual({ currentAboveThreshold: 16900, activated: 16900 });
    model.setPotentials(model.read().cells.map(() => 0));
    const prior = model.read();
    model.advance();
    expect(model.read().counts).toEqual({ currentAboveThreshold: 0, activated: 16900 });
    expect(model.read().cells.every(cell => cell.potential === -1 || cell.potential === 1)).toBe(true);
    expect(model.read().cells.every(cell => cell.colorNumber === 9.9)).toBe(true);
    const stream = model.read().randomState;
    model.setActivations(model.read().cells.map(() => false));
    expect(model.read().counts.activated).toBe(0);
    expect(model.read().randomState).toEqual(stream);
    expect(model.read().tick).toBe(prior.tick + 1);
  });
}

{
  function firstBuilder(
    x: number,
    heading: number,
    overrides: object = {},
  ): Extract<TijuanaAgentInput, { kind: "first-builder" }> {
    const { key: _key, ...base } = thirdBuilder("first", 2, x, 0);
    return {
      ...base,
      key: "first",
      kind: "first-builder",
      heading,
      energy: 12,
      blockSize: 0,
      tooClose: 0,
      penDown: true,
      ...overrides,
    } as Extract<TijuanaAgentInput, { kind: "first-builder" }>;
  }
  function errorCode(action: () => unknown, code: BoundaryCode) {
    try {
      action();
      throw new Error("Expected source operation failure");
    } catch (error) {
      expect(error).toBeInstanceOf(TijuanaRuntimeError);
      expect((error as TijuanaRuntimeError).code).toBe(code);
    }
  }

  describe("Tijuana source boundaries and canonical observations", () => {

    test("modulo-zero retains road writes and real preceding public draws", () => {
      // Reproducible public continuation, never an injected Gaussian/cache value.
      // Each preparation group is two real normals with one real selection between.
      const random = Random.create({ seed: 1 });
      for (let i = 0; i < 37800; i++) {
        random.number({ distribution: "normal", mean: 100, deviation: 10 });
        random.sample([1]);
        random.number({ distribution: "normal", mean: 5, deviation: 1 });
      }
      expect(random.state.continuation.word).toBe(773003557);
      const model = create({ seed: 1 });
      const { blockSize: _block, tooClose: _close, ...base } = firstBuilder(0, 7);
      const second = {
        ...base,
        kind: "second-builder",
        weight: 0.9,
        energy: 10,
        penDown: false,
      } as TijuanaAgentInput;
      const input = scene(model, {
        tick: 4,
        agents: [service(), second],
        globals: globals({ setupDone: false, thirdPhase: 0 }),
        field: () => field({ ctr: "+" }),
      });
      input.randomState = random.state;
      model.setScenario(input);
      random.number({ distribution: "normal", mean: 100, deviation: 10 });
      random.sample([1]);
      expect(
        Math.round(
          random.number({ distribution: "normal", mean: 5, deviation: 1 }),
        ),
      ).toBe(0);
      errorCode(() => model.advanceCityscape(), "zero-divisor");
      const state = model.read();
      const builder = state.agents.find((a) => a.kind === "second-builder")!;
      expect(builder.kind).toBe("second-builder");
      if (builder.kind === "second-builder") {
        expect(builder.weight).toBe(0.899);
        expect(builder.energy).toBe(9.5);
      }
      expect(state.cells.find((f) => f.x === 0 && f.y === 0)!.landValue).toBe(
        0.899 * 7,
      );
      expect(state.randomState).toEqual(random.state);
      expect(state.tick).toBe(5);
      expect(state.history).toHaveLength(0);
    });
  });
}
