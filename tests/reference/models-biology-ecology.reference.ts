import { describe, expect, test } from "bun:test";
import { create as autumn } from "../../models/autumn/model.ts";
import { create as tumor } from "../../models/tumor/model.ts";
import { create as ants } from "../../models/ants/model.ts";
import { create as plants } from "../../models/invasive-plants/model.ts";
import { create as daisy } from "../../models/daisyworld/model.ts";
import { create as termites } from "../../models/termites/model.ts";

describe("Selected biology source procedures", () => {

  test("Autumn transitions living leaves into persistent dead leaves then preflight-stops", () => {
    const tree = autumn({
      seed: 7,
      leafCount: 8,
      temperature: 0,
      rainIntensity: 0,
      sunIntensity: 0,
      windFactor: 10,
    });
    tree.advance(300);
    expect(tree.read().stopped).toBe(true);
    expect(tree.read().leaves.length).toBe(0);
    expect(tree.read().deadLeaves.length).toBe(8);
    const tick = tree.read().tick;
    tree.advance(10);
    expect(tree.read().tick).toBe(tick);
  });

  test("Tumor kill actions preserve source cached reporter until the next completed tick", () => {
    const growth = tumor();
    growth.killOriginalStemCell();
    growth.killMovingStemCell();
    expect(growth.read().cells.length).toBe(0);
    expect(growth.read().cellCount).toBe(2);
    growth.advance();
    expect(growth.read().tick).toBe(1);
    expect(growth.read().cellCount).toBe(0);
    expect(growth.read().stopped).toBe(true);
    growth.advance();
    expect(growth.read().tick).toBe(1);
  });
});

describe("selected ecology collective source mechanisms", () => {
  test("Ants source dimensions, nest and delayed departure", () => {
    const model = ants({ antCount: 2, seed: 9 });
    const initial = model.read();
    expect(initial.cells).toHaveLength(71 * 71);
    expect(initial.cells.filter((c) => c.nest)).toHaveLength(69);
    expect(initial.cells.find((c) => c.x === 0 && c.y === 0)!.nestScent).toBe(
      200,
    );
    expect(initial.foodByPile.every((n) => n > 0)).toBe(true);
    model.advance();
    expect(model.read().ants.map((a) => [a.x, a.y])).toEqual([
      [0, 0],
      [0, 0],
    ]);
    model.advance();
    expect(
      Math.hypot(model.read().ants[0]!.x, model.read().ants[0]!.y),
    ).toBeCloseTo(1, 12);
    expect(model.read().ants[1]!.x).toBe(0);
    expect(model.read().ants[1]!.y).toBe(0);
    model.setRules({ diffusionRate: 0, evaporationRate: 99 });
    expect(model.read().tick).toBe(2);
    expect(() => model.advance(-1)).toThrow(RangeError);
  });
  test("Invasion plus/circle initialization, runoff, drawing and histogram", () => {
    const plus = plants({ initialDensity: 1 });
    expect(plus.read().cells.filter((c) => c.resistance === 100)).toHaveLength(
      305,
    );
    const circle = plants({
      initialDensity: 0,
      initialResistanceShape: "circle",
    });
    expect(
      circle.read().cells.filter((c) => c.resistance === 100),
    ).toHaveLength(145);
    const model = plants({
      initialDensity: 0,
      initialResistanceShape: "none",
      weedKillerRate: 1,
      weedKillerEffectiveness: 1,
      seedProductionRate: 0,
    });
    model.paint(0, 0, "infestation", 100);
    model.paint(1, 0, "infestation", 60);
    model.advance();
    expect(model.read().aggregateInfestation).toBe(30);
    expect(model.read().histogram.counts.reduce((s, n) => s + n, 0)).toBe(1089);
    model.draw(0, 0);
    expect(model.read().tick).toBe(2);
    expect(
      model.read().cells.find((c) => c.x === 0 && c.y === 0)!.resistance,
    ).toBe(100);
    model.clearFields();
    expect(
      model
        .read()
        .cells.every(
          (c) =>
            c.infestation === 0 && c.resistance === 0 && !c.hasResistanceBlock,
        ),
    ).toBe(true);
    model.clearPlots();
    expect(model.read().history).toHaveLength(0);
  });
});
test("daisy nonpositive absorbed energy branch and scenario tick timing", () => {
  const m = daisy({ initialBlackDaisyCount: 0, initialWhiteDaisyCount: 0, albedoSurface: 1 });
  expect(m.read().globalTemperature).toBe(40);
  m.advance();
  expect(m.read().globalTemperature).toBe(60);
  const scenario = daisy({
    initialBlackDaisyCount: 0,
    initialWhiteDaisyCount: 0,
    scenario: "ramp-up-ramp-down",
  });
  scenario.advance(200);
  expect(scenario.read().parameters.solarLuminosity).toBe(0.8);
  scenario.advance();
  expect(scenario.read().parameters.solarLuminosity).toBe(0.805);
  expect(scenario.read().history.at(-1)!.luminosity).toBe(0.8);
});
test("termites conserve chips including carried chips on empty/full and default landscapes", () => {
  for (const density of [0, 20, 100]) {
    const m = termites({ termiteCount: 5, density, seed: 10 });
    const total = m.read().chipCount;
    m.advance(100);
    expect(m.read().chipCount + m.read().carryingCount).toBe(total);
    expect(m.read().tick).toBeNull();
    expect(m.read().work).toBe(100);
    for (const a of m.read().termites) {
      expect(a.x).toBeGreaterThanOrEqual(-100.5);
      expect(a.x).toBeLessThan(100.5);
    }
  }
});
