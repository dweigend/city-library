import { expect, test } from "bun:test";
import { create as feedback } from "../../models/urban-suite-positive-feedback/model.ts";
import { create as path } from "../../models/urban-suite-path-dependence/model.ts";
import { create as cells, type CountRule, type Neighborhood } from "../../models/urban-suite-cells/model.ts";

test("Cells composes all five original neighborhoods and closed count rules", () => {
  for (const [neighborhood, expected] of [["von-neumann", 5], ["moore", 9], ["displaced-von-n", 5], ["h", 7], ["moore-von-n", 13]] as const satisfies readonly (readonly [Neighborhood, number])[]) {
    const model = cells({ neighborhood });
    model.advance();
    expect(model.read().counts.on).toBe(expected);
  }
  for (const rule of ["positive", "exactly-one", "at-most-two"] as const satisfies readonly CountRule[]) {
    const model = cells({ countRule: rule });
    model.setCells(model.read().cells.map(cell => ({ on: cell.y === 0 && [-1, 1].includes(cell.x), onTime: 0, seed: false })));
    model.advance();
    expect(model.read().cells.find(cell => cell.x === 0 && cell.y === 0)!.on).toBe(rule !== "exactly-one");
    expect(model.read().cells.find(cell => cell.x === 20 && cell.y === 20)!.on).toBe(false); // count>0 guard
  }
});

test("Cells default deterministic growth matches the executed original 42-step invariant", () => {
  const model = cells();
  model.advance(42);
  expect(model.read().counts.on).toBe(1697);
  expect(model.read().tick).toBe(42);
});

test("Feedback models reject malformed mutations atomically without invoking data accessors", () => {
  const f = feedback(), p = path({ initialFirmCount: 0 }), c = cells();
  let accessed = false;
  const invalidFirm = { x: 0, y: 0, heading: 0, get movedIn() { accessed = true; return true; } };
  const invalidCells = c.read().cells.map(() => ({ on: false, onTime: 0, seed: false, colorNumber: 140 }));
  for (const mutate of [
    () => f.setActivities(f.read().cells.map(() => 0)),
    () => f.setRules({ alpha: NaN }),
    () => p.setFirms([invalidFirm]),
    () => p.setFirms([{ x: 0, y: 0, heading: 45, movedIn: false }]),
    () => p.setRules({ attemptCount: 0 }),
    () => c.setCells(invalidCells),
    () => c.setRules({ probability: 100.5 }),
    () => c.setCells(c.read().cells.map(() => ({ on: false, onTime: 1, seed: false }))),
    () => c.advance(-1),
  ]) {
    const before = [f.read(), p.read(), c.read()];
    expect(mutate).toThrow();
    expect([f.read(), p.read(), c.read()]).toEqual(before);
  }
  expect(accessed).toBe(false);
  const snapshot = c.read();
  expect(Object.isFrozen(snapshot.cells[0])).toBe(true);
  expect(Object.isFrozen(snapshot.history)).toBe(true);
  const separate = cells({ probability: 0, ageLimit: 0 });
  separate.advance(1002);
  expect(separate.read().history).toHaveLength(1001);
  expect(separate.read().history[0]!.tick).toBe(0);
  expect(separate.read().history[1]!.tick).toBe(3);
  expect(c.read()).toEqual(snapshot);
});
