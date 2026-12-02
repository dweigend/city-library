import { describe, expect, test } from "bun:test";
import { Agent, Grid } from "city-library";
import { create as paths } from "../../models/paths/model.ts";
import { create as crossing } from "../../models/traffic-intersection/model.ts";

describe("selected transport source rules", () => {

  test("Paths preserves the original distance-self all-way tie", () => {
    const model = paths({
      seed: 4,
      walkerCount: 100,
      minimumRoutePopularity: 0,
      walkerVisionDist: 30,
    });
    model.step(3);
    const destinationGrid = Grid.create(
      { x: 101, y: 101, boundary: "wrap" },
      { state: { popularity: 0, route: false } },
    );
    const destination = destinationGrid.fieldAt({ x: 30, y: 0 })!;
    const walker = Agent.create({ kind: "walker" as const, goal: destination });
    const choices = Array.from({ length: 100 }, () =>
      model.bestWayTo(walker, destination),
    );
    const distances = new Set(
      choices.map((field) => Math.hypot(field.x, field.y)),
    );
    expect(distances.size).toBeGreaterThan(1);
  });

  test("Intersection brake distance, unit substeps, hard exits and reporter purity", () => {
    const model = crossing({
      seed: 5,
      freqNorth: 100,
      freqEast: 100,
      maxBrake: 1,
      speedLimit: 10,
    });
    expect(model.brakingDistanceAt(5)).toBe(9);
    model.step(100);
    const state = model.snapshot();
    expect(state.tick).toBe(100);
    expect(
      state.cars.every(
        (car) => car.x >= -17 && car.x < 17 && car.y >= -17 && car.y < 17,
      ),
    ).toBe(true);
    expect(
      state.accidents.every(
        (accident) => accident.clearIn >= 1 && accident.clearIn <= 5,
      ),
    ).toBe(true);
    expect(model.snapshot()).toEqual(state);
    expect(() => model.step(-1)).toThrow();
  });
});
