import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { resolve } from "node:path";
import type { ViteDevServer } from "vite";
import { validateProgressRow, verifyProgress } from "../models/catalog/progress.ts";
import { widgetCounts } from "../models/catalog/sources.ts";
import type { Inputs } from "../models/definition.ts";
import { create as createOffice } from "../models/des-civic-office/model.ts";
import { create as createCharging } from "../models/des-ev-charging/model.ts";
import { create as createOrderBook } from "../models/limited-order-book/model.ts";
import { parseParameters, updateParameters } from "../models/parameters.ts";
import { create as createExchange } from "../models/resource-exchange/model.ts";
import { create as createTaxi } from "../models/taxi-cabs/model.ts";
import { create as createTrafficGrid } from "../models/traffic-grid/model.ts";
import { create as createTijuana, type TijuanaAgentInput } from "../models/urban-suite-tijuana-bordertowns/model.ts";
import { create as createWealthDistribution } from "../models/wealth-distribution/model.ts";
import { modelLabCatalog } from "../ui/model-lab/vite-plugin.ts";
import { globals, scene, service, thirdBuilder } from "./public-contracts/selected-tijuana/scenario.ts";

test("MOD-01: replacing resting orders removes their old entries before matching", () => {
  const market = createOrderBook({ honestTraderCount: 2, cunningTraderCount: 0 });
  for (const price of [10, 11]) {
    market.submitOrder(0, true, price, 2);
    market.submitOrder(1, false, price, 1);
    market.matchmakeAll();
    expect(market.read().bids).toEqual([0]);
    expect(market.read().asks).toEqual([3]);
  }
  market.submitOrder(0, true, 12, 2);
  market.matchmakeAll();
  expect(market.read().latestAmount).toBe(1);
  expect(market.read().bids).toEqual([0]);
  expect(market.read().asks).toEqual([]);
});

test("MOD-08: zero initial wealth leaves gain ratios null and preserves the no-trade boundary", () => {
  const market = createOrderBook({ honestTraderCount: 2, cunningTraderCount: 2, initialCash: 0, initialTokens: 0 });
  const state = market.read();
  expect(state.cunningHonestPercent).toBeNull();
  expect(state.history[0]).toMatchObject({ honestGain: null, cunningGain: null, everyoneGain: null });
  expect(() => market.advance()).toThrow("division by zero");
  expect(market.read().tick).toBe(0);
});

test("MOD-02: the 200-row ledger accepts owned evidence and rejects forged evidence", async () => {
  const rows = await verifyProgress();
  expect(rows).toHaveLength(200);
  const own = rows.find((row) => row.slug === "segregation")!;
  for (const file of ["README.md", "PLAN.md", "AGENTS.md", "models/voting/model.ts"]) {
    const row = structuredClone(own);
    row.stages.implemented.evidence = [file];
    expect(() => validateProgressRow(row)).toThrow(/Implementation evidence/);
    const supplemental = structuredClone(own);
    supplemental.stages["browser-verified"].evidence.push(file);
    expect(() => validateProgressRow(supplemental)).toThrow(/Unrelated evidence/);
  }
  const traversal = structuredClone(own);
  traversal.stages.implemented.evidence.push("models/segregation/../voting/model.ts");
  expect(() => validateProgressRow(traversal)).toThrow(/Unrelated evidence/);
});

test("MOD-03: setup and live parsing consume each own enumerable data descriptor once", () => {
  const constructorInput: Inputs<{ constructor: number }> = {
    constructor: { kind: "number", default: 1 },
  };
  expect(parseParameters(constructorInput)).toEqual({ constructor: 1 });
  const inputs: Inputs<{ count: number }> = {
    count: { kind: "number", default: 2, step: 1 },
  };
  const hidden = Object.defineProperty({}, "count", { value: 9 });
  const current = parseParameters(inputs, hidden);
  expect(current).toEqual({ count: 2 });

  let descriptorReads = 0;
  const options = new Proxy({ count: 3 }, {
    get() { throw new Error("Read the data descriptor directly."); },
    getOwnPropertyDescriptor(target, key) {
      descriptorReads++;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  expect(parseParameters(inputs, options).count).toBe(3);
  expect(descriptorReads).toBe(1);
  expect(updateParameters(inputs, current, options, ["count"]).count).toBe(3);
  expect(descriptorReads).toBe(2);
  expect(updateParameters(inputs, current, hidden, ["count"])).toEqual(current);
  expect(parseParameters(inputs, { count: 1_000_000_000 }).count).toBe(1_000_000_000);
  expect(() => parseParameters(inputs, { count: 1_000_000_000.25 })).toThrow(/step/);
  expect(() => updateParameters(inputs, current, { count: 1_000_000_000.25 }, ["count"])).toThrow(/step/);
});

test("MOD-04 and MOD-06: invalid live records never invoke getters or change model state", () => {
  const traffic = createTrafficGrid({ carCount: 1, power: false });
  const wealth = createWealthDistribution();
  const before = wealth.read().parameters;
  let getterCalls = 0;
  const accessor = (key: string) => Object.defineProperty({}, key, {
    enumerable: true,
    get() { getterCalls++; return undefined; },
  });
  expect(() => traffic.setParameters(accessor("power"))).toThrow(TypeError);
  expect(() => traffic.setParameters({ power: undefined })).toThrow(TypeError);
  expect(traffic.read().parameters.power).toBe(false);
  expect(() => wealth.setRules(accessor("maxVision"))).toThrow(TypeError);
  expect(() => wealth.setRules({ maxVision: undefined })).toThrow(TypeError);
  expect(wealth.read().parameters).toEqual(before);
  expect(getterCalls).toBe(0);
});

test("MOD-04: traffic setup applies explicit signal controls only to the selected intersection", () => {
  const traffic = createTrafficGrid({ carCount: 1, currentPhase: 63, currentAuto: false });
  const { currentIntersectionId, intersections } = traffic.read();
  expect(intersections.find((light) => light.id === currentIntersectionId)).toMatchObject({ phase: 63, auto: false });
  expect(intersections.filter((light) => light.id !== currentIntersectionId).every((light) => light.phase === 0 && light.auto)).toBe(true);
});

test("MOD-07: taxi trip retention keeps aligned recent samples and lifetime income", () => {
  const taxi = createTaxi({ taxicabCount: 1 });
  const [cab] = taxi.cabs();
  for (let trip = 1; trip <= 1002; trip++) {
    Object.assign(cab!, {
      destinationX: cab!.x,
      destinationY: cab!.y,
      currentTripIncome: trip,
      currentTripFieldCount: trip + 1,
      currentTripDuration: trip + 2,
    });
    taxi.dropoffPassenger(cab!);
  }
  const { cabs: [state], tripIncomes, tripDistances, tripDurations } = taxi.read();
  expect(tripIncomes).toHaveLength(1000);
  expect(tripIncomes[0]).toBe(3);
  expect(tripIncomes.at(-1)).toBe(1002);
  expect(tripDistances).toEqual(tripIncomes.map((income) => income + 1));
  expect(tripDurations).toEqual(tripIncomes.map((income) => income + 2));
  expect(state?.totalIncome).toBe(1002 * 1003 / 2);
});

test("MOD-07: Tijuana truncates old pen traces without recycling ordinals until reset", () => {
  const tijuana = createTijuana();
  const builders = Array.from({ length: 10_002 }, (_, index): TijuanaAgentInput => ({
    ...thirdBuilder(`builder-${index}`, index + 1, 84, 0),
    kind: "first-builder",
    heading: 90,
    energy: 12,
    blockSize: 0,
    tooClose: 0,
    penDown: true,
  }));
  tijuana.setScenario(scene(tijuana, {
    tick: 25,
    agents: [service(), ...builders],
    globals: globals({ setupDone: false, thirdPhase: 0 }),
  }));
  tijuana.advanceCityscape();
  const traces = tijuana.read().traces;
  expect(traces).toHaveLength(10_000);
  expect(traces[0]?.ordinal).toBe(2);
  expect(traces.at(-1)?.ordinal).toBe(10_001);
  tijuana.clear();
  expect(tijuana.read().traces).toEqual([]);
}, 30_000);

test("MOD-07: civic office evicts completed details and preserves totals and resident identities", () => {
  const office = createOffice({ residentCount: 0, serviceMinutes: 1 });
  for (let request = 0; request < 501; request++) {
    office.addResident();
    office.addResident();
    office.advance(2);
  }
  office.addResident();
  const { residents, completedResidentCount, totalWaitMinutes } = office.read();
  expect(residents).toHaveLength(1001);
  expect(residents[0]?.number).toBe(3);
  expect(residents.at(-1)).toMatchObject({ number: 1003, status: "granted" });
  expect(completedResidentCount).toBe(1002);
  expect(totalWaitMinutes).toBe(501);
});

test("MOD-07: charging archives both completed and abandoned details while preserving live vehicles", () => {
  const charging = createCharging({ vehicleCount: 0, chargerCount: 1, sessionMinutes: 1 });
  for (let request = 0; request < 501; request++) {
    charging.addVehicle();
    charging.addVehicle();
    charging.abandonWaiting();
    charging.advance();
  }
  charging.addVehicle();
  const { vehicles, completedVehicleCount, abandoned } = charging.read();
  expect(vehicles).toHaveLength(1001);
  expect(vehicles[0]?.number).toBe(3);
  expect(vehicles.at(-1)).toMatchObject({ number: 1003, status: "granted" });
  expect(completedVehicleCount).toBe(501);
  expect(abandoned).toBe(501);
});

test("MOD-09: resource exchange uses canonical setup and step validation", () => {
  expect(() => createExchange({ extra: 1 } as never)).toThrow(/Unknown model option/);
  const exchange = createExchange();
  for (const steps of [-1, 0.5, Infinity, 1_000_001]) {
    expect(() => exchange.advance(steps)).toThrow(/Steps must be/);
  }
  expect(exchange.read().tick).toBe(0);
  exchange.advance(0);
  expect(exchange.read().tick).toBe(0);
  exchange.advance();
  expect(exchange.read().tick).toBe(1);
});

test("MOD-11: XML widget scanning honors both quote styles and ignores nested tags", () => {
  expect(widgetCounts(`<note text="a > b"/><button/>`)).toEqual({ note: 1, button: 1 });
  expect(widgetCounts(`<note text='a > b'><label/></note><!-- <ignored/> --><button/>`)).toEqual({ note: 1, button: 1 });
});

test("CONFIG-02: Vite watches and invalidates the catalog for the root public entry", () => {
  const root = resolve("model-lab-test");
  const watcher = new EventEmitter();
  const watched: string[] = [];
  const virtualModule = {};
  const invalidated: unknown[] = [];
  const server = {
    watcher: Object.assign(watcher, { add: (paths: string[]) => watched.push(...paths) }),
    middlewares: { use() {} },
    moduleGraph: {
      getModuleById: () => virtualModule,
      invalidateModule: (module: unknown) => invalidated.push(module),
    },
  } as unknown as ViteDevServer;
  const configureServer = modelLabCatalog(root).configureServer;
  if (typeof configureServer !== "function") throw new Error("Expected Vite server hook.");
  configureServer.call({} as ThisParameterType<typeof configureServer>, server);
  const publicEntry = resolve(root, "index.ts");
  expect(watched).toContain(publicEntry);
  watcher.emit("all", "change", resolve(root, "index.ts.bak"));
  expect(invalidated).toEqual([]);
  watcher.emit("all", "change", publicEntry);
  expect(invalidated).toEqual([virtualModule]);
});
