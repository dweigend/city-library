import { expect, test } from "bun:test";
import { join } from "node:path";
import * as agenda from "../library/agenda/validate-options.ts";
import * as agent from "../library/agent/validate-options.ts";
import * as state from "../library/world-composition/state.ts";
import * as continuous from "../library/continuous/validate-options.ts";
import * as execution from "../library/execution/validate-options.ts";
import { finite as geometryFinite } from "../library/geometry/space.ts";
import * as geometry from "../library/geometry/validate-options.ts";
import * as graph from "../library/graph/validate-options.ts";
import * as grid from "../library/grid/validate-options.ts";
import * as measurementAndHistory from "../library/measurement-and-history/validate-options.ts";
import * as polygonLayout from "../library/polygon-layout/validate-options.ts";
import * as random from "../library/random/validate-options.ts";
import * as stats from "../library/stats/validate-options.ts";

type RecordHelpers = {
  isPlainRecord: typeof state.isPlainRecord;
  validateOptions: typeof state.validateOptions;
};

const copies: Record<string, RecordHelpers> = {
  "library/agenda/validate-options.ts": agenda,
  "library/agent/validate-options.ts": agent,
  "library/world-composition/state.ts": state,
  "library/continuous/validate-options.ts": continuous,
  "library/execution/validate-options.ts": execution,
  "library/geometry/validate-options.ts": geometry,
  "library/graph/validate-options.ts": graph,
  "library/grid/validate-options.ts": grid,
  "library/measurement-and-history/validate-options.ts": measurementAndHistory,
  "library/polygon-layout/validate-options.ts": polygonLayout,
  "library/random/validate-options.ts": random,
  "library/stats/validate-options.ts": stats,
};

test("all plain-record and options-validation helpers are registered", async () => {
  const root = join(import.meta.dir, "..");
  const paths = [...new Bun.Glob("library/**/*.ts").scanSync(root)];
  const declarations = await Promise.all(paths.map(async path => {
    const source = await Bun.file(join(root, path)).text();
    return [...source.matchAll(/\bfunction\s+(isPlainRecord|validateOptions)\s*\(/g)]
      .map(([, name]) => `${path}:${name}`);
  }));
  const registered = Object.keys(copies).flatMap(path => [`${path}:isPlainRecord`, `${path}:validateOptions`]);
  expect(declarations.flat().sort()).toEqual(registered.sort());
});

for (const [path, { isPlainRecord, validateOptions }] of Object.entries(copies)) {
  test(`${path} recognizes only plain records without reading their own keys`, () => {
    const accessor = {
      get value() { throw new Error("Unexpected getter call."); },
    };
    const unreadable = new Proxy(accessor, {
      ownKeys() { throw new Error("Unexpected own-key read."); },
    });
    for (const value of [{}, Object.create(null), Object.freeze({ a: 1 }), accessor, unreadable]) {
      expect(isPlainRecord(value)).toBe(true);
    }
    const nonRecords = [
      null, undefined, 0, "options", true, Symbol(), [], new Date(), () => {}, Object.create({ a: 1 }),
    ];
    for (const value of nonRecords) expect(isPlainRecord(value)).toBe(false);
  });

  test(`${path} copies only own data into a fresh null-prototype record`, () => {
    const nested = { count: 1 };
    const options = Object.create(null, {
      value: { value: nested },
      missing: { value: undefined },
      ["__proto__"]: { value: 7 },
    });
    const result = validateOptions(options, ["value", "missing", "__proto__", "toString"]);
    expect(result).not.toBe(options);
    expect(Object.getPrototypeOf(result)).toBeNull();
    expect(Reflect.ownKeys(result)).toEqual(["value", "missing", "__proto__"]);
    expect(result.value).toBe(nested);
    expect(result.missing).toBeUndefined();
    expect(result.__proto__).toBe(7);
    expect(Reflect.ownKeys(validateOptions({}, ["constructor", "toString"]))).toEqual([]);
  });

  test(`${path} preserves validation errors and check order without invoking getters`, () => {
    let getterCalls = 0;
    const accessor = (value: object) => Object.defineProperty(value, "value", {
      get() {
        getterCalls++;
        throw new Error("Unexpected getter call.");
      },
    });
    const cases: ReadonlyArray<readonly [unknown, string]> = [
      [null, "Expected a plain options record."],
      [[], "Expected a plain options record."],
      [Object.create({ value: 1 }), "Expected a plain options record."],
      [{ unknown: 1 }, "Unknown option: unknown"],
      [{ first: 1, second: 2 }, "Unknown option: first"],
      [{ unknown: 1, [Symbol()]: 2 }, "Symbol keys are unsupported."],
      [accessor({ unknown: 1 }), "Accessors are unsupported."],
      [accessor({ [Symbol()]: 2 }), "Accessors are unsupported."],
      [Object.defineProperty({}, "value", { set() {} }), "Accessors are unsupported."],
    ];
    for (const [value, message] of cases) {
      // Check the constructor and exact message on the same invocation.
      try {
        validateOptions(value, ["value"]);
      } catch (error) {
        expect(error).toBeInstanceOf(TypeError);
        expect(error).toHaveProperty("message", message);
        continue;
      }
      throw new Error(`Expected TypeError: ${message}`);
    }
    expect(getterCalls).toBe(0);
  });
}

const finiteCopies = {
  "library/geometry/space.ts": geometryFinite,
  "library/grid/validate-options.ts": grid.finite,
  "library/polygon-layout/validate-options.ts": polygonLayout.finite,
};

test("all exported finite helpers are registered", async () => {
  const root = join(import.meta.dir, "..");
  const paths = [...new Bun.Glob("library/**/*.ts").scanSync(root)];
  const declarations = await Promise.all(paths.map(async path => {
    const source = await Bun.file(join(root, path)).text();
    return [...source.matchAll(/\bexport\s+function\s+finite\s*\(/g)].map(() => path);
  }));
  expect(declarations.flat().sort()).toEqual(Object.keys(finiteCopies).sort());
});

for (const [path, finite] of Object.entries(finiteCopies)) {
  test(`${path} finite validates coordinates without coercion`, () => {
    for (const value of [-0, Number.MIN_VALUE, -Number.MAX_VALUE, Number.MAX_VALUE])
      expect(Object.is(finite(value), value)).toBe(true);
    for (const value of [undefined, "1", new Number(1)])
      expect(() => finite(value)).toThrow(new TypeError("Value must be numeric."));
    for (const value of [NaN, Infinity, -Infinity])
      expect(() => finite(value, "Coordinate")).toThrow(new RangeError("Coordinate must be finite."));
  });
}
