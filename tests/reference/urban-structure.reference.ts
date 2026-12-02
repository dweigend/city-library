import { expect, test } from "bun:test";
import { Random } from "city-library";
import { create as structureOne } from "../../models/urban-suite-structure-from-randomness-1/model.ts";
import { create as structureTwo } from "../../models/urban-suite-structure-from-randomness-2/model.ts";

test("Structure1 naturally reaches a zero recolor error after committing activity but before tick", () => {
  const model = structureOne();
  // A five-color toroidal null mode: self and four faces contain exactly one
  // value4 and four values-1, so the source mean becomes exactly zero everywhere.
  model.setActivities(model.read().cells.map(cell => ((cell.x + 64.5) + 2 * (cell.y + 64.5)) % 5 === 0 ? 4 : -1));
  const prior = model.read();
  expect(() => model.advance()).toThrow("Division by zero");
  const failed = model.read();
  expect(failed.totalActivity).toBe(0);
  expect(failed.cells.every(cell => cell.activity === 0)).toBe(true);
  expect(failed.cells.map(cell => cell.colorNumber)).toEqual(prior.cells.map(cell => cell.colorNumber));
  expect(failed.tick).toBe(0);
  expect(failed.history).toEqual(prior.history); // no invented successful sample
  expect(failed.randomState).toEqual(prior.randomState);
  expect(() => model.advance()).toThrow("Division by zero");
  model.setRules({ keepAddingRandomness: true });
  model.advance();
  expect(model.read().cells.every(cell => Math.abs(cell.activity) === 1)).toBe(true);
  expect(model.read().tick).toBe(1);
});

test("Structure setup/noise consume explicit public choices and pure reads do not", () => {
  const one = structureOne({ seed: 19 }), two = structureTwo({ seed: 19 });
  const stream = Random.create({ seed: 19 });
  for (let i = 0; i < 16900; i++) stream.sample([-1, 1]);
  expect(one.read().randomState).toEqual(stream.state);
  expect(two.read().randomState).toEqual(stream.state);
  const before = one.read(); one.read(); one.advance(0);
  expect(one.read()).toEqual(before);
  one.setActivities(before.cells.map(() => 1));
  one.setRules({ keepAddingRandomness: true });
  one.advance(); two.advance();
  for (let i = 0; i < 16900; i++) stream.sample([1, -1]);
  expect(one.read().randomState).toEqual(stream.state);
  expect(two.read().randomState).toEqual(stream.state);
  expect(one.read().cells.every(cell => cell.activity === 0 || cell.activity === 2)).toBe(true);
});

test("Structure2 stages the exact old field before independent signed additions", () => {
  const model = structureTwo({ seed: 6 });
  model.setPotentials(model.read().cells.map(cell => cell.x === -64.5 && cell.y === -64.5 ? 5 : 0));
  model.advance();
  const result = model.read();
  const faceKeys = new Set(["-64.5,-64.5", "-63.5,-64.5", "64.5,-64.5", "-64.5,-63.5", "-64.5,64.5"]);
  expect(result.cells.filter(cell => faceKeys.has(`${cell.x},${cell.y}`)).every(cell => [0,2].includes(cell.potential))).toBe(true);
  expect(result.cells.filter(cell => !faceKeys.has(`${cell.x},${cell.y}`)).every(cell => [-1,1].includes(cell.potential))).toBe(true);
  expect(result.tick).toBe(1);
});

test("Structure fixtures/rules reject unknown, sparse, accessor and invalid data atomically", () => {
  const one = structureOne(), two = structureTwo();
  let invoked = false;
  const accessor = Object.defineProperty({}, "threshold", { enumerable: true, get() { invoked = true; return 1; } });
  const values = one.read().cells.map(() => 1);
  const accessorValues = [...values];
  Object.defineProperty(accessorValues, "100", { get() { invoked = true; return 1; } });
  const mutations = [
    () => one.setActivities(values.map(() => 0)),
    () => one.setActivities(values.slice(1)),
    () => one.setActivities(accessorValues),
    () => one.setActivities(values.map((v,i) => i === 9000 ? NaN : v)),
    () => one.setRules({ seed: 2 } as never),
    () => one.advance(-1),
    () => two.setRules(accessor),
    () => two.setRules({ threshold: 0.15 }),
    () => two.setPotentials(new Array(16900)),
    () => two.setActivations(values as never),
  ];
  for (const mutate of mutations) {
    const beforeOne = one.read(), beforeTwo = two.read();
    expect(mutate).toThrow();
    expect(one.read()).toEqual(beforeOne);
    expect(two.read()).toEqual(beforeTwo);
  }
  expect(invoked).toBe(false);
});
