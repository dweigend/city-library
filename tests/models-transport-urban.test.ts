import { describe, expect, test } from "bun:test";
import { create as grid } from "../models/traffic-grid/model.ts";
import { create as goal } from "../models/traffic-grid-goal/model.ts";
import { create as taxi, inputs, type TaxiParameters } from "../models/taxi-cabs/model.ts";
import { Random } from "city-library";
import { create as paths } from "../models/paths/model.ts";
import { create as basic } from "../models/traffic-basic/model.ts";
import { create as lanes } from "../models/traffic-2-lanes/model.ts";
import { create as crossing } from "../models/traffic-intersection/model.ts";
import { create as feedback } from "../models/urban-suite-positive-feedback/model.ts";
import { create as path } from "../models/urban-suite-path-dependence/model.ts";
import { create as cells } from "../models/urban-suite-cells/model.ts";
import { create as awareness } from "../models/urban-suite-awareness/model.ts";
import { create as pollution } from "../models/urban-suite-pollution/model.ts";
import { create as recycling } from "../models/urban-suite-recycling/model.ts";
import { create as sprawl } from "../models/urban-suite-sprawl-effect/model.ts";
import { create as economic } from "../models/urban-suite-economic-disparity/model.ts";
import { create as structureTwo } from "../models/urban-suite-structure-from-randomness-2/model.ts";
import { create as structureOne } from "../models/urban-suite-structure-from-randomness-1/model.ts";
import {
create,TijuanaRuntimeError,
type TijuanaAgentInput,
type BoundaryCode
} from "../models/urban-suite-tijuana-bordertowns/model.ts";
import { field, globals, job, scene, service, thirdBuilder } from "./public-contracts/selected-tijuana/scenario.ts";

{
  function noDemand(): Partial<TaxiParameters> {
    return Object.fromEntries(
      Object.keys(inputs)
        .filter((key) => key.startsWith("prob-"))
        .map((key) => [key, 0]),
    );
  }

  describe("selected city traffic public contracts", () => {
    test("grid initial stopped accounting precedes initial speed assignment", () => {
      const model = grid({ seed: 2, carCount: 12 });
      const initial = model.snapshot();
      expect(initial.stoppedCarCount).toBe(12);
      expect(initial.cars.every((car) => car.waitTime === 1)).toBe(true);
      expect(initial.intersections.length).toBe(25);
      expect(new Set(initial.cars.map((car) => `${car.x},${car.y}`)).size).toBe(
        12,
      );
      expect(initial.history[0]!.stoppedCarCount).toBe(12);
      expect(initial.cars.some((car) => car.speed > 0)).toBe(true);
    });

    test("signal phase uses equality before advancing; power changes have deferred recoloring", () => {
      const model = grid({ carCount: 1, ticksPerCycle: 3 });
      const initial = model.snapshot();
      const selected = initial.currentIntersectionId;
      model.setParameters({ power: false, currentAuto: false });
      expect(model.snapshot().cells).toEqual(initial.cells);
      model.changeLight();
      const selectedLight = model
        .snapshot()
        .intersections.find((light) => light.id === selected)!;
      expect(selectedLight.greenLightUp).toBe(false);
      const horizontalLight = model
        .snapshot()
        .cells.find(
          (cell) => cell.x === selectedLight.x - 1 && cell.y === selectedLight.y,
        )!;
      expect(horizontalLight.color).toBe("#ffffff");
      model.step(3);
      expect(model.snapshot().phase).toBe(0);
      expect(
        model.snapshot().intersections.find((light) => light.id === selected)!
          .auto,
      ).toBe(false);
    });

    test("grid selection accepts an actual intersection; goal selection takes nearest", () => {
      const plain = grid({ carCount: 1 });
      const targeted = goal({ carCount: 1 });
      const background = plain
        .snapshot()
        .cells.find((cell) => !cell.intersection)!;
      expect(plain.selectIntersection(background)).toBe(false);
      expect(targeted.selectIntersection(background)).toBe(true);
      const intersection = plain.snapshot().intersections.at(-1)!;
      expect(plain.selectIntersection(intersection)).toBe(true);
      expect(plain.snapshot().currentIntersectionId).toBe(intersection.id);
    });

    test("goal work/home references remain distinct and watch cleanup preserves enlarged source car", () => {
      const model = goal({ seed: 4, carCount: 8 });
      const initial = model.snapshot();
      expect(
        initial.cars.every(
          (car) => car.houseId !== car.workId && car.goalId === car.workId,
        ),
      ).toBe(true);
      const id = initial.cars[0]!.id;
      model.watchCar(id);
      expect(model.snapshot().cars.find((car) => car.id === id)!.size).toBe(2);
      expect(
        model
          .snapshot()
          .cells.filter((cell) => ["house", "work"].includes(cell.label)).length,
      ).toBe(2);
      model.stopWatching();
      expect(model.snapshot().watchedCarId).toBe(null);
      expect(model.snapshot().cars.find((car) => car.id === id)!.size).toBe(2);
      expect(
        model
          .snapshot()
          .cells.some((cell) => ["house", "work"].includes(cell.label)),
      ).toBe(false);
      model.step(100);
      expect(model.snapshot().cars.length).toBe(8);
      expect(model.snapshot().tick).toBe(100);
    });

    test("taxi phase changes at source pre-step period boundary and wraps all five phases", () => {
      const model = taxi({ taxicabCount: 1, lengthOfTimePeriod: 2, ...noDemand() });
      model.step(2);
      expect(model.snapshot().currentPhase).toBe("AM Peak");
      model.step(1);
      expect(model.snapshot().currentPhase).toBe("Midday");
      model.step(2);
      expect(model.snapshot().currentPhase).toBe("PM Peak");
      model.step(2);
      expect(model.snapshot().currentPhase).toBe("Evening");
      model.step(2);
      expect(model.snapshot().currentPhase).toBe("Early Morning");
      model.step(2);
      expect(model.snapshot().currentPhase).toBe("AM Peak");
    });

    test("taxi current passenger count and completed-trip samples conserve accounting", () => {
      const model = taxi({
        seed: 8,
        taxicabCount: 25,
        waitTimeMean: 200,
        waitTimeSd: 0,
      });
      model.step(400);
      const state = model.snapshot();
      expect(state.cabs.length).toBe(25);
      expect(state.cabs.some((cab) => cab.tripIncomes.length > 0)).toBe(true);
      for (const cab of state.cabs) {
        expect(cab.totalDistanceMiles).toBe(cab.businessDistanceMiles + cab.deadheadDistanceMiles);
        expect(cab.tripIncomes.length).toBe(cab.tripDistances.length);
        expect(cab.tripIncomes.length).toBe(cab.tripDurations.length);
        expect(cab.totalIncome).toBeCloseTo(
          cab.tripIncomes.reduce((sum, value) => sum + value, 0),
          10,
        );
        expect(cab.totalTripCount).toBe(
          cab.tripIncomes.length + (cab.vacancy ? 0 : 1),
        );
      }
    });
  });

  test("public Grid speed procedures retain overshoot and negative following-speed source boundaries", () => {
    const model = grid({ carCount: 2 });
    const [first, second] = model.cars();
    const location = model.roads.find(
      (field) =>
        field.color === "#ffffff" &&
        model.grid.fieldAt({ x: field.x + 1, y: field.y })!.road,
    )!;
    first!.move({ to: location });
    first!.upCar = false;
    const ahead = model.grid.fieldAt({ x: location.x + 1, y: location.y })!;
    second!.move({ to: ahead });
    second!.upCar = false;
    second!.speed = 0.01;
    model.setCarSpeed(first!);
    expect(first!.speed).toBeCloseTo(-0.089, 12);
    second!.move({ to: { x: 0, y: 0 } });
    first!.speed = 1;
    model.setCarSpeed(first!);
    expect(first!.speed).toBe(1.099);
  });

  test("Taxi U-turn bypasses occupancy while ordinary movement waits, and only movement charges fare", () => {
    const model = taxi({
      taxicabCount: 2,
      ...noDemand(),
      eachGridCost: 1,
      eachTickCost: 0.5,
    });
    const [first, second] = model.cabs();
    first!.move({ to: { x: 3, y: 3 } });
    second!.move({ to: { x: 3, y: 4 } });
    first!.rotate(0 - first!.heading);
    model.moveUp(first!);
    expect(first!.totalDistanceMiles).toBe(0);
    first!.rotate(90 - first!.heading);
    first!.vacancy = false;
    first!.currentTripIncome = 2;
    model.makeUTurn(first!);
    expect(first!.x).toBe(3);
    expect(first!.y).toBe(4);
    expect(first!.heading).toBe(270);
    expect(first!.businessDistanceMiles).toBe(1);
    expect(first!.currentTripIncome).toBe(3.5);
    first!.destinationX = 3;
    first!.destinationX2 = 3;
    first!.destinationY = 4;
    first!.destinationY2 = 4;
    model.dropoffPassenger(first!);
    expect(first!.vacancy).toBe(true);
    expect(first!.totalIncome).toBe(3.5);
    expect(first!.tripIncomes).toEqual([3.5]);
  });

  test("Taxi generated passengers age before pickup and zero patience removes them immediately", () => {
    const model = taxi({
      taxicabCount: 1,
      waitTimeMean: 0,
      waitTimeSd: 0,
      ...noDemand(),
      "prob-cbd-cbd-AM": 1,
    });
    model.generateDemand("cbd", "cbd");
    expect(model.passengers().length).toBe(1);
    expect(model.passengers()[0]!.beenWaiting).toBe(0);
    model.passengersWaitForRide();
    expect(model.passengers().length).toBe(0);
    expect(model.snapshot().tick).toBe(0);
  });

  test("Goal faces its local choice before speed lookup while retaining the setup upCar flag", () => {
    const model = goal({ carCount: 2 });
    const [commuter, blocker] = model.cars();
    const junction = model.intersections.find(
      (field) => field.x > -10 && field.x < 10 && field.y > -10 && field.y < 10,
    )!;
    commuter!.move({ to: junction });
    commuter!.upCar = true;
    commuter!.rotate(180 - commuter!.heading);
    commuter!.speed = 0.4;
    commuter!.house = model.grid.fieldAt({ x: junction.x - 3, y: junction.y })!;
    commuter!.work = model.grid.fieldAt({ x: junction.x + 3, y: junction.y })!;
    commuter!.goal = commuter!.work;

    const downField = model.grid.fieldAt({ x: junction.x, y: junction.y - 1 })!;
    blocker!.move({ to: downField });
    blocker!.upCar = false;
    blocker!.speed = 0;
    downField.color = "#e33131";
    const waitBefore = commuter!.waitTime;

    model.step();

    expect(commuter!.heading).toBe(90);
    expect(commuter!.upCar).toBe(true);
    expect(commuter!.speed).toBe(0);
    expect(commuter!.x).toBe(junction.x);
    expect(commuter!.y).toBe(junction.y);
    expect(commuter!.waitTime).toBe(waitBefore + 1);
    expect(model.snapshot().phase).toBe(1);
    expect(model.snapshot().tick).toBe(1);
  });
}

describe("selected transport source rules", () => {
  test("Paths building toggles use toroidal radius and do not advance time", () => {
    const model = paths({ walkerCount: 0 });
    model.toggleBuilding({ x: -50, y: 0 });
    model.toggleBuilding({ x: 50, y: 0 });
    expect(model.snapshot().buildings).toHaveLength(0);
    expect(model.snapshot().tick).toBe(0);
    expect(() => model.setParameters({ walkerCount: 3 } as never)).toThrow();
  });

  test("Basic clamps speed and respects setup-only population", () => {
    const model = basic({ seed: 1, carCount: 1, acceleration: 0.0099 });
    model.step(200);
    expect(model.snapshot().cars[0]!.speed).toBe(1);
    expect(model.snapshot().cars[0]!.x).toBeGreaterThanOrEqual(-25.5);
    expect(model.snapshot().cars[0]!.x).toBeLessThan(25.5);
    expect(() => model.setParameters({ carCount: 2 } as never)).toThrow();
    const before = model.snapshot();
    expect(model.snapshot()).toEqual(before);
    expect(model.step(0)).toBe(0);
    expect(model.snapshot()).toEqual(before);
  });

  test("Two lanes preserves selected car when shrinking a live population", () => {
    const model = lanes({ carCount: 10 });
    const selected = model.snapshot().cars[3]!.id;
    model.selectCar(selected);
    model.setParameters({ carCount: 1 });
    model.step();
    expect(model.snapshot().cars.map((car) => car.id)).toEqual([selected]);
    expect(model.snapshot().selectedCarId).toBe(selected);
    model.setParameters({ carCount: 82 });
    model.step();
    expect(model.snapshot().cars).toHaveLength(82);
    expect(
      model.snapshot().cars.every((car) => car.y >= -1 && car.y <= 1),
    ).toBe(true);
  });

  test("Intersection uses strict elapsed time and yellow completes even in manual mode", () => {
    const model = crossing({
      freqNorth: 0,
      freqEast: 0,
      greenLength: 1,
      yellowLength: 1,
    });
    model.step(2);
    expect(
      model.snapshot().lights.some((light) => light.color === "yellow"),
    ).toBe(false);
    model.step();
    expect(
      model.snapshot().lights.some((light) => light.color === "yellow"),
    ).toBe(true);
    expect(model.snapshot().ticksAtLastChange).toBe(2);
    model.setParameters({ auto: false });
    model.step(2);
    expect(
      model.snapshot().lights.some((light) => light.color === "yellow"),
    ).toBe(false);
    expect(model.snapshot().ticksAtLastChange).toBe(4);
  });
});

test("Feedback smooths the old field before powers and maximum normalization", () => {
  const model = feedback({ alpha: 2, mooreNeighborhood: true });
  model.setActivities(model.read().cells.map(cell => cell.y === 10 && [9, 10].includes(cell.x) ? 1 : 0));
  const stream = model.read().randomState;
  model.advance();
  const state = model.read();
  expect(state.cells.filter(cell => cell.activity === 1)).toHaveLength(6);
  expect(state.cells.filter(cell => cell.activity === 0.25)).toHaveLength(6);
  expect(state.totalActivity).toBeCloseTo(7.5, 12);
  expect(state.activityDistribution.slice(0, 6)).toEqual(Array(6).fill(1));
  expect(state.randomState).toEqual(stream);
});

test("Feedback preserves alpha-zero powers and reports positive-alpha zero normalization failure", () => {
  const model = feedback({ alpha: 0 });
  model.setActivities(model.read().cells.map(() => 0));
  model.setRules({ alpha: 2 });
  const failure = model.read();
  expect(() => model.advance()).toThrow("normalize");
  expect(model.read()).toEqual(failure);
  model.setRules({ alpha: 0 });
  model.advance();
  expect(model.read().totalActivity).toBe(441);
  expect(model.read().tick).toBe(1);
  model.setRules({ alpha: 1 });
  const field = model.read().cells;
  model.advance();
  expect(model.read().cells).toEqual(field);
  expect(model.read().tick).toBe(2);
});

test("Path repeats every search attempt after certain settlement and retains cardinal cells", () => {
  const model = path({ seed: 12, initialFirmCount: 0, increasingReturns: 0, attemptCount: 3 });
  model.setQualities(model.read().cells.map(() => 1));
  model.setFirms([{ x: 0, y: 0, heading: 0, movedIn: false }]);
  model.advance();
  const stream = Random.create({ seed: 12 });
  for (let i = 0; i < 121 + 3 * 3; i++) stream.number(); // setup qualities, then 2 turns + acceptance per attempt
  expect(model.read().randomState).toEqual(stream.state);
  expect(model.read().counts).toEqual({ firmCount: 1, settledFirmCount: 1, searchingFirmCount: 0 });
  expect(Number.isInteger(model.read().firms[0]!.x)).toBe(true);
  expect(Number.isInteger(model.read().firms[0]!.y)).toBe(true);
  const once = path({ seed: 12, initialFirmCount: 0, increasingReturns: 0, attemptCount: 1 });
  once.setQualities(once.read().cells.map(() => 1));
  once.setFirms([{ x: 0, y: 0, heading: 0, movedIn: false }]);
  once.advance();
  expect([model.read().firms[0]!.x, model.read().firms[0]!.y]).not.toEqual([once.read().firms[0]!.x, once.read().firms[0]!.y]);
});

test("Path radius counts include searching/self firms across wrapping edges and refresh at go", () => {
  const model = path({ initialFirmCount: 0, increasingReturns: 0, regionSize: 0 });
  model.setQualities(model.read().cells.map(() => 1));
  model.setFirms([
    { x: 5, y: 0, heading: 0, movedIn: true },
    { x: -5, y: 0, heading: 0, movedIn: true },
  ]);
  expect(model.read().largestFirmCount).toBe(1);
  const before = model.read();
  model.setRules({ regionSize: 1 });
  expect(model.read().largestFirmCount).toBe(1); // cached source global, not rewritten by the slider
  expect(model.read().randomState).toEqual(before.randomState);
  model.advance();
  expect(model.read().largestFirmCount).toBe(2);
  expect(model.read().firms.map(firm => firm.x)).toEqual([5, -5]);
  model.disturb();
  expect(model.read().largestFirmCount).toBe(2); // searching firms still belong to the population
});

test("Path births one child and errors atomically when no parent exists", () => {
  const model = path({ initialFirmCount: 0, increasingReturns: 0, birth: true });
  const empty = model.read();
  expect(() => model.advance()).toThrow("parent");
  expect(model.read()).toEqual(empty);
  model.setQualities(model.read().cells.map(() => 1));
  model.setFirms([{ x: 2, y: 3, heading: 90, movedIn: true }]);
  model.advance();
  expect(model.read().counts.firmCount).toBe(2);
  expect(model.read().firms[0]).toMatchObject({ x: 2, y: 3, movedIn: true });
  model.advance();
  expect(model.read().counts.firmCount).toBe(3);
});

test("Path histogram counts occupied patches rather than firms and exposes all pure ties", () => {
  const model = path({ initialFirmCount: 0 });
  model.setFirms([
    { x: 0, y: 0, heading: 0, movedIn: true },
    { x: 0, y: 0, heading: 0, movedIn: false },
    { x: 1, y: 0, heading: 0, movedIn: false },
  ]);
  const observed = model.read();
  expect(observed.histogram.counts.reduce((a, b) => a + b, 0)).toBe(2);
  expect(observed.histogram.edges.at(-1)).toBe(3);
  expect(observed.winningAreas).toHaveLength(1);
  expect(observed.winningAreas[0]).toMatchObject({ x: 0, y: 0, occupantCount: 2 });
  model.read(); model.read();
  expect(model.read()).toEqual(observed);
  const warnings = path({ initialFirmCount: 121, distribute: true });
  expect(warnings.read().counts.firmCount).toBe(0);
  expect(warnings.read().warnings).toEqual(["Can't distribute, fewer fields than people."]);
});

test("Cells probability endpoints consume qualifying trials but no trial for impossible counts", () => {
  for (const probability of [0, 100]) {
    const model = cells({ seed: 19, probability, ageLimit: 0 });
    model.advance();
    const oracle = Random.create({ seed: 19 });
    for (let i = 0; i < 4; i++) oracle.number();
    expect(model.read().randomState).toEqual(oracle.state);
    expect(model.read().counts.on).toBe(probability === 0 ? 1 : 5);
  }
  const empty = cells({ countRule: "at-most-two" });
  empty.setCells(empty.read().cells.map(() => ({ on: false, onTime: 0, seed: false })));
  const stream = empty.read().randomState;
  empty.advance();
  expect(empty.read().randomState).toEqual(stream);
  expect(empty.read().tick).toBe(1);
  expect(empty.read().counts.on).toBe(0);
});

test("Cells ages against pre-step ticks, retains dead seed markers and ordinary black reactivation", () => {
  const model = cells({ probability: 0, ageLimit: 1 });
  model.advance(2);
  expect(model.read().counts.on).toBe(1);
  model.advance();
  expect(model.read().counts.on).toBe(0);
  expect(model.read().cells.find(cell => cell.x === 0 && cell.y === 0)).toMatchObject({ seed: true, on: false, onTime: 0, colorNumber: 0 });
  model.setCells(model.read().cells.map(cell => ({
    on: cell.x === -1 && cell.y === 0, onTime: cell.x === -1 && cell.y === 0 ? 3 : 0,
    seed: cell.seed, colorNumber: 0,
  })));
  model.setRules({ probability: 100 });
  model.advance();
  expect(model.read().cells.find(cell => cell.x === 0 && cell.y === 0)).toMatchObject({ seed: true, on: true, onTime: 3, colorNumber: 0 });
});

test("Cells scientific recolor overwrites nonseed cycle colors but retains seed memory", () => {
  const model = cells();
  model.advance();
  expect(model.read().cells.find(cell => cell.x === 1 && cell.y === 0)!.colorNumber).toBe(100);
  const stream = model.read().randomState;
  model.cycleColors();
  expect(model.read().randomState).toEqual(stream);
  expect(model.read().tick).toBe(1);
  expect(model.read().cells.find(cell => cell.x === 1 && cell.y === 0)!.colorNumber).toBe(99.99);
  model.advance();
  expect(model.read().cells.find(cell => cell.x === 1 && cell.y === 0)!.colorNumber).toBe(100);
  expect(model.read().cells.find(cell => cell.seed)!.colorNumber).toBeCloseTo(9.89, 12);
  const before = model.read();
  model.addRandomSeed();
  expect(model.read().tick).toBe(before.tick);
  expect(model.read().cells.some(cell => cell.seed && cell.onTime === 2 && cell.colorNumber === 9.9)).toBe(true);
});

test("Awareness freezes senders but reselects recipients and excludes transient negative awareness", () => {
  const model = awareness({ personCount: 0, centerCount: 0 });
  model.setPeople([11, 10, 1, 0].map(value => ({ x: 0, y: -0.5, heading: 0, awareness: value })));
  model.advance();
  // After black-land losses only the first person sends. The second reaches10,
  // but cannot send in this phase; the fourth's temporary−1 excludes it.
  expect(model.read().people.map(person => person.awareness)).toEqual([10, 10, 1, 0]);
  expect(model.read().counts).toEqual({ activistCount: 0, wellInformedPersonCount: 2, awarePersonCount: 0, unawarePersonCount: 2, centerCount: 0 });
});

test("Awareness uses the even-height half-cell torus and moves before changing heading", () => {
  const model = awareness({ personCount: 0, centerCount: 0 });
  model.setPeople([{ x: 0, y: 18.75, heading: 0, awareness: 0 }]);
  model.setCenters([{ x: 0, y: -18.5, kind: "original", nonUsage: 100 }]);
  model.advance();
  expect(model.read().people[0]!.x).toBe(0);
  expect(model.read().people[0]!.y).toBe(-18.25);
  expect(model.read().people[0]!.awareness).toBe(5);
  expect(model.read().cells.find(field => field.center !== null)?.nonUsage).toBe(0);
  const before = model.read();
  expect(() => model.placeCenter({ x: 0, y: 0 })).toThrow();
  expect(model.read()).toEqual(before);
});

test("Awareness center expiry is strict, painting retains age and empty means are explicit", () => {
  const model = awareness({ personCount: 0, centerCount: 0, nonUsageLimit: 5 });
  model.setCenters([{ x: 0, y: 0.5, kind: "created", nonUsage: 4 }]);
  model.advance();
  expect(model.read().counts.centerCount).toBe(1);
  expect(model.read().meanNonUsage).toBe(5);
  const rng = model.read().randomState;
  model.placeCenter({ x: 0, y: 0.5 });
  expect(model.read().cells.find(field => field.x === 0 && field.y === 0.5)).toMatchObject({ center: "original", nonUsage: 5 });
  expect(model.read().randomState).toEqual(rng);
  model.advance();
  expect(model.read().meanNonUsage).toBeNull();
  expect(model.read().meanAwareness).toBeNull();
  expect(model.read().done).toBe(false);
});

test("Pollution new people wait until next tick, while newly planted trees immediately clean", () => {
  // Independent Mulberry draws from seed13 are .5663,.3601,.07059,.04817:
  // two turns, successful birth<.2, successful planting<.1.
  const model = pollution({ seed: 13, initialPersonCount: 0, powerPlantCount: 0, birthRate: 0.2, plantingRate: 0.1 });
  model.setPeople([{ x: 0, y: 0, heading: 0, health: 5 }]);
  model.setEnvironment(model.read().cells.map(() => ({ pollution: 0.5, powerPlant: false })));
  model.advance();
  const observed = model.read();
  expect(observed.counts).toEqual({ personCount: 2, treeCount: 1, powerPlantCount: 0 });
  expect(observed.people.map(person => person.health)).toEqual([4.9, 5]);
  expect(observed.trees[0]!.health).toBe(4.9);
  expect(observed.people[0]!.x).toBe(observed.people[1]!.x);
  expect(observed.trees[0]!.x).toBe(observed.people[0]!.x);
  const local = observed.cells.find(field => Math.abs(field.x - observed.trees[0]!.x) < 0.5 && Math.abs(field.y - observed.trees[0]!.y) < 0.5)!;
  expect(local.pollution).toBe(0);
  expect(observed.totalPollution).toBeCloseTo(4473 * 0.5 - 9 * 0.5, 9);
});

test("Pollution strict exposure and health thresholds preserve whole-person ordering", () => {
  for (const [concentration, expected] of [[0.5, 0.9], [0.500001, 0.8499999]] as const) {
    const model = pollution({ initialPersonCount: 0, powerPlantCount: 0, birthRate: 0, plantingRate: 0 });
    model.setPeople([{ x: 0, y: 0, heading: 0, health: 1 }]);
    model.setEnvironment(model.read().cells.map(() => ({ pollution: concentration, powerPlant: false })));
    model.advance();
    expect(model.read().people[0]!.health).toBeCloseTo(expected, 12);
  }
  // Same successful-birth seed as above; health after walking is4, so no birth.
  const threshold = pollution({ seed: 13, initialPersonCount: 0, powerPlantCount: 0, birthRate: 0.2, plantingRate: 0 });
  threshold.setPeople([{ x: 0, y: 0, heading: 0, health: 4.1 }]);
  threshold.advance();
  expect(threshold.read().counts.personCount).toBe(1);
});

test("Pollution Moore diffusion wraps an impulse and live plant rates wait for the next plant phase", () => {
  const model = pollution({ initialPersonCount: 0, powerPlantCount: 0, birthRate: 0, plantingRate: 0 });
  model.setPeople([{ x: 10, y: 10, heading: 0, health: 5 }]);
  model.setEnvironment(model.read().cells.map(field => ({ pollution: field.x === 35 && field.y === 31 ? 8 : 0, powerPlant: false })));
  model.advance();
  const result = model.read();
  expect(result.totalPollution).toBeCloseTo(8, 12);
  expect(result.cells.find(field => field.x === -35 && field.y === -31)!.pollution).toBeCloseTo(0.8, 12);
  model.setEnvironment(result.cells.map(field => ({ pollution: 0, powerPlant: field.x === 0 && field.y === 0 })));
  model.setRules({ pollutingRate: 5 });
  expect(model.read().totalPollution).toBe(0);
  model.advance();
  expect(model.read().totalPollution).toBe(5);
});

test("Recycling quantizes regeneration and preserves the conditional waste draw", () => {
  const restored = recycling({ seed: 183, recyclerCount: 0, wastefulCount: 0, resourceRegeneration: 25 });
  restored.setResources(restored.read().cells.map(field => field.x === 0 && field.y === 0 ? "recycled" : "new"));
  restored.advance();
  // First draw .027219: integer100=2<2.5 passes, continuous2.7219 would fail.
  expect(restored.read().landPercentages.new).toBe(100);

  const waste = recycling({ seed: 2149, recyclerCount: 0, wastefulCount: 0, resourceRegeneration: 25 });
  waste.setResources(waste.read().cells.map(field => field.x === 0 && field.y === 0 ? "waste" : "new"));
  waste.advance();
  // First integer5=0; second draw .025202 gives integer100=2, also passing.
  expect(waste.read().landPercentages.new).toBe(100);

  const noTrial = recycling({ seed: 1, recyclerCount: 0, wastefulCount: 0 });
  noTrial.setResources(noTrial.read().cells.map(field => field.x === 0 && field.y === 0 ? "waste" : "new"));
  noTrial.advance();
  const stream = Random.create({ seed: 1 });
  expect(stream.number()).toBeGreaterThan(0.2);
  expect(noTrial.read().randomState).toEqual(stream.state); // first trial fails; no second draw
  expect(noTrial.read().landPercentages.waste).toBeCloseTo(100 / 1225, 12);
});

test("Recycling seeking crosses the torus, harvests origin first and refuses over-cap consumption", () => {
  const model = recycling({ recyclerCount: 0, wastefulCount: 0, resourceRegeneration: 0, agentsSeekResources: true });
  model.setResources(model.read().cells.map(field => field.x === -17 && field.y === 0 ? "new" : "waste"));
  model.setPeople([{ kind: "wasteful", x: 17, y: 0, heading: 0, energy: 1 }]);
  model.advance();
  expect(model.read().people[0]).toMatchObject({ x: -17, y: 0, heading: 90, energy: 0 });
  expect(model.read().cells.find(field => field.x === -17 && field.y === 0)!.resource).toBe("new");

  model.setPeople([{ kind: "wasteful", x: 0, y: 0, heading: 0, energy: 49 }]);
  model.setResources(model.read().cells.map(() => "new"));
  model.advance();
  expect(model.read().people[0]!.energy).toBe(48);
  expect(model.read().landPercentages.new).toBe(100);
});

{
  describe("Urban Suite Sprawl Effect public composition", () => {
    test("source patience and phase boundaries retain identity and move half a patch", () => {
      const model = sprawl({ personCount: 1, smoothness: 1, maxAttraction: 15, seekerPatience: 1, waitBetweenSeeking: 5 });
      model.setAttractions(model.read().cells.map(() => 0));
      model.setAgents([{ kind: "seeker", x: 0, y: 0, heading: 0, patienceCounter: 1, stayCounter: 0 }]);
      const id = model.read().agents[0]!.id;
      model.advance();
      let state = model.read();
      expect(state.agents[0]).toMatchObject({ id, kind: "seeker", x: 0, y: 0.5, patienceCounter: 0 });
      expect(state.totalAttraction).toBeCloseTo(0.01, 14);
      model.advance(); state = model.read();
      expect(state.agents[0]).toMatchObject({ id, kind: "house", x: 0, y: 0.5, stayCounter: 4 });
      expect(state.totalAttraction).toBeCloseTo(0.06, 14);
      model.advance(4); state = model.read();
      expect(state.agents[0]).toMatchObject({ id, kind: "seeker", x: 0, y: 0.5, patienceCounter: 1 });
      expect(state.tick).toBe(6);
    });
  });

  function originCell<T extends { readonly x: number; readonly y: number }>(cells: readonly T[]): T {
    return cells.find(cell => cell.x === 0 && cell.y === 0)!;
  }

  describe("Urban Suite Economic Disparity public composition", () => {
    test("zero candidate helper STOP still runs complete cumulative land impacts", () => {
      const model = economic({ testCount: 0, poorPersonCountPerStep: 5, richPersonCountPerStep: 5 });
      model.setAgents([{ kind: "job", x: 0, y: 0, utility: 0 }]);
      model.setLand(model.read().cells.map(() => ({ price: 40, quality: 40 })));
      model.advance(); const state = model.read();
      expect(state.counts).toEqual({ jobCount: 1, richPersonCount: 5, poorPersonCount: 5 }); expect(state.counter).toBe(10);
      expect(state.agents.every(person => person.x === 0 && person.y === 0 && person.utility === 0)).toBe(true);
      expect(originCell(state.cells).price).toBeCloseTo(38.914033536687384, 12);
      expect(originCell(state.cells).quality).toBe(originCell(state.cells).price);
      expect(state.medianTravelDistance).toEqual({ rich: 0, poor: 0 });
      expect(state.tick).toBe(1);
    });
    test("job cap removes one oldest even without births and refreshes offset cache", () => {
      const model = economic({ poorPersonCountPerStep: 0, richPersonCountPerStep: 0, maxJobCount: 5 });
      model.setAgents(Array.from({ length: 5 }, (_, i) => ({ kind: "job" as const, x: i * 10, y: 0, utility: 0 })));
      const before = model.read().agents.map(person => person.id);
      model.advance(); const state = model.read();
      expect(state.agents.map(person => person.id)).toEqual(before.slice(1)); expect(state.counter).toBe(0);
      expect(originCell(state.cells).sdDistance).toBe(10.01);
      expect(state.medianTravelDistance).toEqual({ rich: undefined, poor: undefined });
    });
    test("strict counter boundary creates only after crossing and resets remainder", () => {
      const model = economic({ testCount: 0, poorPersonCountPerStep: 5, richPersonCountPerStep: 5, residentsPerJob: 10, deathRate: 0 });
      model.advance(); expect(model.read().counter).toBe(10); expect(model.read().counts.jobCount).toBe(1);
      model.advance(); expect(model.read().counter).toBe(0); expect(model.read().counts.jobCount).toBe(2);
      expect(model.read().agents.find(person => person.kind === "job" && (person.x !== 0 || person.y !== 0))!.utility).toBe(0);
    });
    test("poor/rich candidate equations preserve factor100 and endpoint priority effects", () => {
      const model = economic();
      const here = originCell(model.read().cells);
      expect(here.poorUtility).toBe((1 / (here.sdDistance / 100 + 0.1)) * (1 / here.price));
      expect(here.richUtility).toBe((1 / (here.sdDistance + 0.1)) * here.quality);
      model.setRules({ poorPricePriority: 1, richQualityPriority: 1 });
      const current = originCell(model.read().cells);
      expect(current.poorUtility).toBe((1 / current.price) ** 2);
      expect(current.richUtility).toBe(current.quality ** 2);
    });
  });
}

{
  test("Structure1 stages the old four-face field and preserves total without normalization", () => {
    const model = structureOne();
    model.setActivities(model.read().cells.map(cell => cell.x === -64.5 && cell.y === -64.5 ? 5 : 0));
    const ids = model.read().cells.map(cell => cell.id), stream = model.read().randomState;
    model.advance();
    const state = model.read();
    expect(state.cells.filter(cell => cell.activity === 1).map(cell => [cell.x, cell.y]).sort())
      .toEqual([[-64.5,-64.5],[-63.5,-64.5],[64.5,-64.5],[-64.5,-63.5],[-64.5,64.5]].sort());
    expect(state.totalActivity).toBe(5);
    expect(state.cells.filter(cell => cell.activity === 1).every(cell => cell.colorNumber === 9.9)).toBe(true);
    expect(state.cells.filter(cell => cell.activity === 0).every(cell => cell.colorNumber === 5)).toBe(true);
    expect(state.randomState).toEqual(stream);
    expect(state.cells.map(cell => cell.id)).toEqual(ids);
    expect(state.tick).toBe(1);
  });

  test("Structure2 activation uses a strict threshold and records activated cells", () => {
    const model = structureTwo({ threshold: 10 });
    const allCells = model.read().cells;
    model.setPotentials(allCells.map(() => 10));
    expect(model.read().counts.currentAboveThreshold).toBe(0);
    model.setPotentials(allCells.map(() => 12));
    model.advance();
    expect(model.read().counts).toEqual({ currentAboveThreshold: allCells.length, activated: allCells.length });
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
    test("hard forward reaches a valid unit endpoint and records its deleted source birth", () => {
      const model = create();
      model.setScenario(
        scene(model, {
          tick: 25,
          agents: [service(), firstBuilder(84, 90)],
          globals: globals({ setupDone: false, thirdPhase: 0 }),
          field: () => field(),
        }),
      );
      model.advanceCityscape();
      const state = model.read();
      // fd1 reaches85; the subsequent patch-ahead2 is outside and the builder dies.
      expect(state.counts.firstBuilderCount).toBe(0);
      expect(state.traces.map((t) => [t.from.x, t.to.x])).toEqual([[84, 85]]);
      expect(
        state.traces.every(
          (t) => t.birthOrdinal === 2 && !Object.hasOwn(t, "id"),
        ),
      ).toBe(true);
      expect(state.tick).toBe(26);
    });

    test("raw fractional n-of shortage retains preceding tick and Gaussian draw", () => {
      const model = create({ seed: 1 });
      model.setScenario(
        scene(model, {
          tick: 25,
          agents: [service(), job()],
          globals: globals({ setupDone: false, thirdPhase: 0 }),
          field: (x, y) =>
            field({
              occupied: "maquiladora",
              ...(y === 0 && x >= 0 && x < 5 ? { water: 2, electricity: 3 } : {}),
            }),
        }),
      );
      const before = model.read();
      const reference = Random.create({ seed: 1 });
      reference.state = before.randomState;
      reference.number({ distribution: "normal", mean: 100, deviation: 10 });
      // F=round(5*.7/6)=1, request.2 from empty candidates must not truncate to0.
      errorCode(() => model.advanceCityscape(), "sample-shortage");
      expect(model.read().randomState).toEqual(reference.state);
      expect(model.read().tick).toBe(26);
      expect(model.read().history).toHaveLength(0);
      expect(model.read().lastFailure!.action).toBe("cityscape");
    });
  });
}
