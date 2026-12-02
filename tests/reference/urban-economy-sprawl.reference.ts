import { describe, expect, test } from "bun:test";
import { create as sprawl } from "../../models/urban-suite-sprawl-effect/model.ts";
import { create as economic } from "../../models/urban-suite-economic-disparity/model.ts";

const origin = <T extends { readonly x: number; readonly y: number }>(cells: readonly T[]) => cells.find(cell => cell.x === 0 && cell.y === 0)!;

describe("Urban Suite Sprawl Effect public composition", () => {
  test("house degradation is sequential and <= includes the cap", () => {
    const model = sprawl({ maxAttraction: 0, smoothness: 1, personCount: 1 });
    model.setAgents([
      { kind: "house", x: 0, y: 0, heading: 0, patienceCounter: 0, stayCounter: 9 },
      { kind: "house", x: 0, y: 0, heading: 90, patienceCounter: 0, stayCounter: 9 },
    ]);
    model.advance();
    expect(origin(model.read().cells).attraction).toBe(0);
    model.setAgents([{ kind: "house", x: 0, y: 0, heading: 0, patienceCounter: 0, stayCounter: 9 }]);
    model.advance(); expect(origin(model.read().cells).attraction).toBe(0.05);
    model.advance(); expect(origin(model.read().cells).attraction).toBe(0);
  });
  test("integer attraction0 versus positive fraction consumes different target continuation", () => {
    const a = sprawl({ personCount: 1, maxAttraction: 15, smoothness: 1 });
    const b = sprawl({ personCount: 1, maxAttraction: 15, smoothness: 1 });
    a.setAttractions(a.read().cells.map(() => 0)); b.setAttractions(b.read().cells.map(() => 0.1));
    const fixture = [{ kind: "seeker" as const, x: 0, y: 0, heading: 0, patienceCounter: -1, stayCounter: 0 }];
    a.setAgents(fixture); b.setAgents(fixture);
    expect(a.read().randomState).toEqual(b.read().randomState);
    a.advance(); b.advance();
    expect(a.read().randomState).not.toEqual(b.read().randomState);
    expect(a.read().agents[0]!.kind).toBe("seeker"); expect(b.read().agents[0]!.kind).toBe("seeker");
    expect(a.read().agents[0]!.patienceCounter).toBe(-1);
  });
  test("equal superior side probes choose left, source turn remains a bounded random angle", () => {
    const model = sprawl({ personCount: 1, smoothness: 1, maxAttraction: 15, seekerSearchAngle: 90 });
    model.setAttractions(model.read().cells.map(cell => cell.y === 0 && Math.abs(cell.x) === 1 ? 3 : 0));
    model.setAgents([{ kind: "seeker", x: 0, y: 0, heading: 0, patienceCounter: 1, stayCounter: 0 }]);
    model.advance(); const person = model.read().agents[0]!;
    expect(person.heading).toBeGreaterThan(270); expect(person.heading).toBeLessThan(360);
    expect(person.x).toBeLessThan(0); expect(person.y).toBeGreaterThan(0);
    expect(person.patienceCounter).toBe(0);
  });
  test("live rules preserve cached threshold; invalid fixtures and pure reads are atomic", () => {
    const model = sprawl({ personCount: 1, smoothness: 1 });
    model.setRules({ maxAttraction: 0 }); expect(model.read().buildThreshold).toBe(7);
    const before = model.read();
    expect(Object.isFrozen(before.agents[0])).toBe(true); expect(Object.isFrozen(before.cells[0])).toBe(true);
    for (const action of [() => model.setRules({ seekerSearchAngle: 0 }), () => model.setRules({ population: 3 } as never), () => model.setAttractions(before.cells.map(() => -1)), () => model.setAgents([{ kind: "seeker", x: 17.5, y: 0, heading: 0, patienceCounter: 1, stayCounter: 0 }]), () => model.advance(-1)]) {
      expect(action).toThrow(); expect(model.read()).toEqual(before);
    }
    model.advance(0); expect(model.read()).toEqual(before);
  });
});

describe("Urban Suite Economic Disparity public composition", () => {
  test("travel median is Agent weighted actual distance, independent of +.01 cache", () => {
    const model = economic({ poorPersonCountPerStep: 0, richPersonCountPerStep: 0 });
    model.setAgents([
      { kind: "job", x: 0, y: 0, utility: 0 },
      { kind: "rich", x: 0, y: 0, utility: 0 }, { kind: "rich", x: 0, y: 0, utility: 0 },
      { kind: "rich", x: 3, y: 4, utility: 0 }, { kind: "poor", x: 3, y: 4, utility: 0 },
    ]);
    expect(model.read().medianTravelDistance).toEqual({ rich: 0, poor: 5 });
    expect(model.read().cells.find(cell => cell.x === 3 && cell.y === 4)!.sdDistance).toBe(5.01);
  });
  test("fixture validation is complete before writes and detached reads consume no stream", () => {
    const model = economic(); const before = model.read();
    expect(Object.isFrozen(before.cells[0])).toBe(true); expect(Object.isFrozen(before.agents[0])).toBe(true);
    let invoked = false;
    const getter = { get price() { invoked = true; return 40; }, quality: 40 };
    for (const action of [() => model.setAgents([]), () => model.setAgents([{ kind: "job", x: 44.5, y: 0, utility: 0 }]), () => model.setLand(before.cells.map((_, i) => i === 0 ? getter : ({ price: 40, quality: 40 }))), () => model.setRules({ deathRate: 16 }), () => model.setViewMode("unknown" as never)]) {
      expect(action).toThrow(); expect(model.read()).toEqual(before);
    }
    expect(invoked).toBe(false); model.advance(0); expect(model.read()).toEqual(before);
  });
});

test("closed fixture arrays reject extra fields, sparse entries and getters before mutation", () => {
  const a = sprawl({ personCount: 1, smoothness: 1 }), b = economic();
  const beforeA = a.read(), beforeB = b.read();
  const attractions = Object.assign(beforeA.cells.map(() => 0), { extra: 3 });
  const land = Object.assign(beforeB.cells.map(() => ({ price: 40, quality: 40 })), { extra: 3 });
  const people = Object.assign([{ kind: "job" as const, x: 0, y: 0, utility: 0 }], { extra: 3 });
  const sparse = Array<number>(1225);
  let read = false;
  const getter = beforeA.cells.map(() => 0);
  Object.defineProperty(getter, "1224", { get() { read = true; return 0; } });
  expect(() => a.setAttractions(attractions)).toThrow(); expect(() => a.setAttractions(sparse)).toThrow(); expect(() => a.setAttractions(getter)).toThrow();
  expect(() => b.setLand(land)).toThrow(); expect(() => b.setAgents(people)).toThrow(); expect(read).toBe(false);
  expect(a.read()).toEqual(beforeA); expect(b.read()).toEqual(beforeB);
  const fieldIds = beforeA.cells.map(cell => cell.id);
  a.setAttractions(beforeA.cells.map(() => 0)); expect(a.read().cells.map(cell => cell.id)).toEqual(fieldIds);
  const economicIds = beforeB.cells.map(cell => cell.id);
  b.setLand(beforeB.cells.map(() => ({ price: 40, quality: 40 }))); expect(b.read().cells.map(cell => cell.id)).toEqual(economicIds);
});
