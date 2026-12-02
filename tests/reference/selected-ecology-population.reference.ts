import { test, expect } from "bun:test";
import { create as shepherds } from "../../models/shepherds/model.ts";
test("shepherd carries same unique sheep, never deletes populations, samples efficiency at fifty", () => {
  const m = shepherds({ seed: 4 });
  const setup = m.read();
  m.advance(49);
  const s = m.read();
  expect(s.sheep.length).toBe(150);
  expect(s.shepherds.length).toBe(30);
  expect(s.history.length).toBe(1);
  expect(s.herdingEfficiency).toBe(setup.herdingEfficiency);
  const ids = s.shepherds.flatMap((a) =>
    a.carriedSheep ? [a.carriedSheep] : [],
  );
  expect(new Set(ids).size).toBe(ids.length);
  expect(s.sheep.filter((a) => a.hidden).length).toBe(ids.length);
  for (const p of s.shepherds) {
    if (p.carriedSheep) {
      const sheep = s.sheep.find((a) => a.id === p.carriedSheep)!;
      expect([sheep.x, sheep.y]).toEqual([p.x, p.y]);
    }
  }
  m.advance();
  expect(m.read().history.at(-1)!.tick).toBe(50);
});
