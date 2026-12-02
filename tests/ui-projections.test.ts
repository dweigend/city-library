import { describe, expect, test } from "bun:test";
import { create } from "../models/neighborhood-heat-intervention/model.ts";
import { heatMap } from "../models/neighborhood-heat-intervention/ui.ts";
import { create as createEnergy } from "../models/household-energy-demand/model.ts";
import { create as createBattery } from "../models/solar-battery-microgrid/model.ts";
import { create as createBasin } from "../models/stormwater-retention/model.ts";
import { create as createTrees } from "../models/urban-tree-watering/model.ts";
import { treesData } from "../models/urban-tree-watering/ui.ts";
import { type SpatialData, scientificPalette, collectionDiagram, type CollectionRow } from "../ui/index.ts";
import { create as waste } from "../models/des-waste-collection/model.ts";
import { scene as wasteScene } from "../models/des-waste-collection/scene.ts";
import { create as dispatch } from "../models/des-emergency-dispatch/model.ts";
import { scene as dispatchScene } from "../models/des-emergency-dispatch/scene.ts";
import { create as bikes } from "../models/des-bike-redistribution/model.ts";
import { scene as bikeScene } from "../models/des-bike-redistribution/scene.ts";
import { create as water } from "../models/des-water-allocation/model.ts";
import { scene as waterScene } from "../models/des-water-allocation/scene.ts";
import { create as maintenance } from "../models/des-machine-maintenance/model.ts";
import { scene as maintenanceScene } from "../models/des-machine-maintenance/scene.ts";
import { readFileSync } from "node:fs";
import { indexedColor } from "../ui/palette/indexed-color.ts";
import { create as createOffice } from "../models/des-civic-office/model.ts";
import { officeScene } from "../models/des-civic-office/scene.ts";
import { create as createCharging } from "../models/des-ev-charging/model.ts";
import { chargingScene } from "../models/des-ev-charging/scene.ts";
import { create as createBuffer } from "../models/des-goods-buffer/model.ts";
import { bufferScene } from "../models/des-goods-buffer/scene.ts";
import { create as createBuses } from "../models/des-bus-interchange/model.ts";
import { busScene } from "../models/des-bus-interchange/scene.ts";
import { create as createParcels } from "../models/des-parcel-logistics/model.ts";
import { parcelScene } from "../models/des-parcel-logistics/scene.ts";
import { create as createHousing } from "../models/residential-occupancy/model.ts";
import { housingData } from "../models/residential-occupancy/ui.ts";
import { create as createCrossing } from "../models/pedestrian-crossing-phases/model.ts";
import { crossingData } from "../models/pedestrian-crossing-phases/ui.ts";
import { create as createRecycling } from "../models/household-recycling-behavior/model.ts";
import { recyclingNodes } from "../models/household-recycling-behavior/ui.ts";
import { create as createZoning } from "../models/zoning-scenario-comparison/model.ts";
import { zoningData } from "../models/zoning-scenario-comparison/ui.ts";
import { create as createMembership } from "../models/workplace-household-membership/model.ts";
import { membershipNodes } from "../models/workplace-household-membership/ui.ts";
import { chartGeometry, niceTicks, numericSpacing, prepareChartData, tickText } from "../ui/views/chart.ts";
import type { SpatialAgent, SpatialData as SpatialDataUi } from "../ui/definition.ts";
import {
  canvasPoint,
  isPointInSceneSymbol,
  symbolDimensions,
  symbolRotation,
  validateBufferDimensions,
  validateCanvasGeometry,
} from "../ui/views/spatial-geometry.ts";

describe("neighborhood heat observation geometry", () => {
  test("the same heat index has the same color across geometry and time", () => {
    const narrow = create({ width: 2, shadeCooling: 0 });
    const wide = create({ width: 8, shadeCooling: 0 });
    const initial = narrow.read();
    const initialColor = heatMap(initial).cells![0]!.color;
    wide.advance(10);
    expect(heatMap(wide.read()).cells!.every(cell => cell.color === initialColor)).toBe(true);
    narrow.setShadeCooling(2);
    narrow.advance();
    const cooled = narrow.read();
    const projection = heatMap(cooled);
    expect(projection.cells!.filter(cell => cell.x < 0).every(cell => cell.color !== initialColor)).toBe(true);
    expect(projection.cells!.filter(cell => cell.x > 0).every(cell => cell.color === initialColor)).toBe(true);
    expect(heatMap(initial).cells!.every(cell => cell.color === initialColor)).toBe(true);
    expect(narrow.read()).toEqual(cooled);
  });
  test("describes real centered unit fields without mutating time or measurements", () => {
    const instance = create({ width: 4 });
    const initial = instance.read();
    expect(initial.width).toBe(4);
    expect(initial.height).toBe(4);
    expect(initial.fields.map(field => [field.x, field.y])).toEqual([
      [-1.5, -1.5], [-0.5, -1.5], [0.5, -1.5], [1.5, -1.5],
      [-1.5, -0.5], [-0.5, -0.5], [0.5, -0.5], [1.5, -0.5],
      [-1.5, 0.5], [-0.5, 0.5], [0.5, 0.5], [1.5, 0.5],
      [-1.5, 1.5], [-0.5, 1.5], [0.5, 1.5], [1.5, 1.5],
    ]);
    expect(initial.fields.filter(field => field.shaded).every(field => field.x < 0)).toBe(true);
    expect(instance.read()).toEqual(initial);
    expect(Object.isFrozen(initial.fields)).toBe(true);
    expect(initial.fields.every(field => Object.isFrozen(field))).toBe(true);
    instance.advance();
    const next = instance.read();
    expect(next.tick).toBe(1);
    expect(next.fields.map(field => [field.id, field.x, field.y])).toEqual(initial.fields.map(field => [field.id, field.x, field.y]));
    expect(next.fields.filter(field => field.shaded).every(field => field.heatIndex === 29.5)).toBe(true);
    expect(next.fields.filter(field => !field.shaded).every(field => field.heatIndex === 30)).toBe(true);
    expect(initial.fields.every(field => field.heatIndex === 30)).toBe(true);
  });

  test("live cooling affects the same shaded geometry and retains original rule values", () => {
    const instance = create({ width: 2, shadeCooling: 0 });
    instance.advance(3);
    expect(instance.read().fields.every(field => field.heatIndex === 30)).toBe(true);
    instance.setShadeCooling(2);
    const before = instance.read();
    instance.advance();
    const after = instance.read();
    expect(after.tick).toBe(4);
    expect(after.meanHeat).toBe(29);
    expect(after.fields.filter(field => field.shaded).every(field => field.heatIndex === 28)).toBe(true);
    expect(after.fields.map(field => [field.x, field.y, field.shaded])).toEqual(before.fields.map(field => [field.x, field.y, field.shaded]));
  });
});

describe("detached observations for city resource visuals", () => {
  test("tree moisture colors use a fixed domain independent of display population", () => {
    const small = createTrees({ seed: 17, treeCount: 2, dailyLiters: 0 });
    const large = createTrees({ seed: 17, treeCount: 40, dailyLiters: 0 });
    const first = small.read();
    const larger = large.read();
    expect(larger.trees[0]!.moistureLiters).toBe(first.trees[0]!.moistureLiters);
    expect(treesData(first).agents[0]!.color).toBe(treesData(larger).agents[0]!.color);
    const oldColor = treesData(first).agents[0]!.color;
    small.advance();
    expect(treesData(small.read()).agents[0]!.color).not.toBe(oldColor);
    expect(treesData(first).agents[0]!.color).toBe(oldColor);
    expect(small.read().tick).toBe(1);
  });
  test("household display quantities retain the aggregate load and completed interval", () => {
    const instance = createEnergy({ householdCount: 10, shiftedShare: 1 });
    instance.advance(13);
    const observation = instance.read();
    expect(observation.householdDemandKw * observation.parameters.householdCount).toBeCloseTo(observation.demandKw, 12);
    expect(observation.householdBaseKw).toBe(0.3);
    expect(observation.householdPeakKw).toBe(1.2);
    expect(observation.demandHour).toBe(12);
    expect(instance.read()).toEqual(observation);
    expect(observation.tick).toBe(13);
  });

  test("battery interval flows explain the observed storage change without advancing time", () => {
    const instance = createBattery({ seed: 17 });
    for (let interval = 0; interval < 30; interval += 1) {
      const before = instance.read();
      instance.advance();
      const after = instance.read();
      expect(after.energyKwh - before.energyKwh).toBeCloseTo(
        after.solarKw - after.demandKw + after.intervalImportedKwh - after.intervalExportedKwh, 12,
      );
      expect(after.intervalImportedKwh).toBeGreaterThanOrEqual(0);
      expect(after.intervalExportedKwh).toBeGreaterThanOrEqual(0);
      expect(instance.read()).toEqual(after);
    }
  });

  test("catchment geometry and basin interval flows are detached and conserve volume", () => {
    const instance = createBasin({ capacityM3: 3 });
    const initial = instance.read();
    expect(initial.catchment.fields).toHaveLength(9);
    expect(new Set(initial.catchment.fields.map(field => `${field.x}:${field.y}`)).size).toBe(9);
    expect(initial.catchment.fields.every(field => field.areaM2 === 10 && field.runoffShare === 0.5)).toBe(true);
    expect(Object.isFrozen(initial.catchment.fields[0])).toBe(true);
    expect(() => { (initial.catchment.fields[0] as { x: number }).x = 100; }).toThrow();
    for (let interval = 0; interval < 8; interval += 1) {
      const before = instance.read();
      instance.advance();
      const after = instance.read();
      expect(after.storedM3 - before.storedM3 + after.intervalDischargedM3 + after.intervalOverflowM3)
        .toBeCloseTo(after.intervalInflowM3, 12);
      expect(instance.read()).toEqual(after);
    }
    expect(instance.read().catchment.fields[0]!.x).toBe(initial.catchment.fields[0]!.x);
  });

  test("extra reads preserve seeded battery and tree continuation", () => {
    const readBattery = createBattery({ seed: 17 });
    const untouchedBattery = createBattery({ seed: 17 });
    const readTrees = createTrees({ seed: 17, dailyLiters: 20 });
    const untouchedTrees = createTrees({ seed: 17, dailyLiters: 20 });
    for (let index = 0; index < 20; index += 1) { readBattery.read(); readTrees.read(); }
    readBattery.advance(30); untouchedBattery.advance(30);
    readTrees.advance(30); untouchedTrees.advance(30);
    expect(readBattery.read()).toEqual(untouchedBattery.read());
    const read = readTrees.read();
    const untouched = untouchedTrees.read();
    expect(read.moistureCapacityLiters).toBe(12);
    expect(read.history).toEqual(untouched.history);
    expect(read.trees.map(({ moistureLiters, receivedLiters }) => ({ moistureLiters, receivedLiters })))
      .toEqual(untouched.trees.map(({ moistureLiters, receivedLiters }) => ({ moistureLiters, receivedLiters })));
    expect(read.trees.reduce((sum, tree) => sum + tree.receivedLiters, 0)).toBe(read.wateredLiters);
  });

  test("resource UI imports are inert without browser globals", async () => {
    for (const slug of ["household-energy-demand", "solar-battery-microgrid", "stormwater-retention", "urban-tree-watering"]) {
      const entry = await import(`../models/${slug}/ui.ts`);
      expect(typeof entry.ui.mount).toBe("function");
    }
  });
});

{
  function count(scene: SpatialData, prefix: string, filledOnly = false) {
    return scene.agents.filter(agent => agent.id.startsWith(prefix) && (!filledOnly || agent.filled !== false)).length;
  }
  function bounded(scene: SpatialData) {
    expect(new Set(scene.agents.map(agent => agent.id)).size).toBe(scene.agents.length);
    for (const agent of scene.agents) {
      expect(Math.abs(agent.x) + (agent.extent?.width ?? 0) / 2).toBeLessThan(scene.width / 2);
      expect(Math.abs(agent.y) + (agent.extent?.height ?? 0) / 2).toBeLessThan(scene.height / 2);
    }
    for (const label of scene.labels ?? []) {
      expect(Math.abs(label.x)).toBeLessThan(scene.width / 2);
      expect(Math.abs(label.y)).toBeLessThan(scene.height / 2);
    }
  }

  describe("five detached spatial infrastructure scenes", () => {
    test("waste patches and load slots conserve all twelve original units", () => {
      for (const loadCapacity of [1, 12]) {
        const instance = waste({ loadCapacity });
        for (let minute = 0; minute <= 40; minute++) {
          const state = instance.read();
          const before = structuredClone(state);
          const scene = wasteScene(state);
          expect(count(scene, "waste:")).toBe(state.remainingWasteUnitCount);
          expect(count(scene, "load:", true)).toBe(state.carriedWasteUnitCount);
          expect(count(scene, "load:")).toBe(loadCapacity);
          expect(state.remainingWasteUnitCount + state.carriedWasteUnitCount + state.deliveredWasteUnitCount).toBe(12);
          expect(state).toEqual(before);
          expect(instance.read()).toEqual(before);
          bounded(scene);
          instance.advance();
        }
      }
    });

    test("dispatch preserves four-node topology and every assigned team through capacity shrink", () => {
      const instance = dispatch({ responderCount: 3 });
      instance.setResponders(1);
      for (let minute = 0; minute <= 20; minute++) {
        const state = instance.read();
        const before = structuredClone(state);
        const scene = dispatchScene(state);
        expect(count(scene, "call:")).toBe(3);
        expect(count(scene, "team:")).toBe(state.busyResponderCount);
        expect(count(scene, "idle-team:")).toBe(Math.max(0, state.parameters.responderCount - state.busyResponderCount));
        expect(scene.segments).toHaveLength(state.edges.length);
        expect(scene.labels!.map(label => label.text)).toContain("Call 2 · p0");
        expect(instance.read()).toEqual(before);
        bounded(scene);
        instance.advance();
      }
    });

    test("all bike slots and bike dots agree with stores and closed fleet including cargo", () => {
      const instance = bikes({ targetBikeCount: 6, truckCapacity: 6 });
      for (let minute = 0; minute <= 12; minute++) {
        const state = instance.read();
        const before = structuredClone(state);
        const scene = bikeScene(state);
        expect(count(scene, "bike-slot:")).toBe(54);
        expect(count(scene, "bike-slot:", true) + count(scene, "cargo:")).toBe(state.totalBikeCount);
        expect(state.totalBikeCount).toBe(18);
        expect(scene.segments).toHaveLength(2);
        expect(instance.read()).toEqual(before);
        bounded(scene);
        instance.advance();
      }
    });

    test("water keeps twelve allocation glyphs through reserved, delivered and newly funded states", () => {
      const instance = water({ supplyUnitCount: 3 });
      for (let minute = 0; minute < 5; minute++) {
        const state = instance.read();
        const before = structuredClone(state);
        const scene = waterScene(state);
        expect(count(scene, "allocation:")).toBe(12);
        expect(count(scene, "allocation:", true)).toBe(state.supplied);
        expect(12 - count(scene, "allocation:", true)).toBe(state.unmet);
        expect(instance.read()).toEqual(before);
        bounded(scene);
        instance.addSupply();
        instance.advance();
      }
    });

    test("repair-team triangles represent canonical claims, including retained assignments", () => {
      const instance = maintenance({ repairTeamCount: 3, repairMinutes: 10 });
      instance.advance(4);
      instance.setRepairTeams(1);
      for (let minute = 4; minute <= 25; minute++) {
        const state = instance.read();
        const before = structuredClone(state);
        const scene = maintenanceScene(state);
        expect(scene.agents.filter(agent => state.machines.some(machine => machine.id === agent.id))).toHaveLength(3);
        expect(count(scene, "crew:")).toBe(state.busyRepairTeamCount);
        expect(count(scene, "idle-crew:")).toBe(Math.max(0, state.parameters.repairTeamCount - state.busyRepairTeamCount));
        expect(instance.read()).toEqual(before);
        bounded(scene);
        instance.advance();
      }
    });
  });
}

{
  const binding = JSON.parse(readFileSync(new URL("../models/catalog/acceptance/urban-feedback-reference-evidence/color-bindings.json", import.meta.url), "utf8")) as {
    lookup: { rgb1400: number[][]; sha256: string };
  };
  const hex = (rgb: readonly number[]) => "#" + rgb.map(channel => channel.toString(16).padStart(2, "0")).join("");

  test("all1400 numeric bins match independently observed official runtime RGB outputs", () => {
    expect(binding.lookup.rgb1400).toHaveLength(1400);
    for (const [index, rgb] of binding.lookup.rgb1400.entries()) {
      const color = (index + 0.25) / 10;
      expect(indexedColor(color)).toBe(hex(rgb));
      expect(indexedColor(color + 280)).toBe(hex(rgb));
      expect(indexedColor(color - 280)).toBe(hex(rgb));
    }
  });

  test("floor boundaries and cycle wrapping retain source numeric shade distinctions", () => {
    expect(indexedColor(100)).toBe("#020204");
    expect(indexedColor(100.09999)).toBe("#020204");
    expect(indexedColor(100.1)).toBe("#030407");
    expect(indexedColor(109.9999)).toBe("#fbfcfd");
    expect(indexedColor(-0.01)).toBe("#fefcfd");
    expect(indexedColor(9.9)).toBe("#ffffff");
    expect(indexedColor(140)).toBe("#000000");
  });

  test("invalid values fail before lookup and repeated projections remain independent", () => {
    for (const value of [NaN, Infinity, -Infinity]) expect(() => indexedColor(value)).toThrow(RangeError);
    for (const value of ["105", null, undefined, true, {}, new Number(105)]) expect(() => indexedColor(value as number)).toThrow(TypeError);
    const before = JSON.stringify(binding.lookup.rgb1400);
    const inputs = Object.freeze([9.9, 0, 105, -0.01]);
    const expected = ["#ffffff", "#000000", "#345da9", "#fefcfd"];
    expect(inputs.map(indexedColor)).toEqual(expected);
    expect(inputs.map(indexedColor)).toEqual(expected);
    expect(JSON.stringify(binding.lookup.rgb1400)).toBe(before);
  });

  // Declared target guard for IEEE rounding, not an observed source-engine result.
  test("negative subnormal normalization stays in the final color bin", () => {
    expect(indexedColor(-Number.MIN_VALUE)).toBe(hex(binding.lookup.rgb1400[1399]!));
    expect(indexedColor(Number.MIN_VALUE)).toBe(hex(binding.lookup.rgb1400[0]!));
    expect(indexedColor(-0)).toBe(indexedColor(0));
  });
}

describe("five detached service and transport scenes", () => {
  test("office renders each resident once and capacity slots stay distinct from retained claims", () => {
    const office = createOffice({ residentCount: 4, clerkCount: 3 });
    office.setClerks(1);
    const state = office.read();
    const before = structuredClone(state);
    const scene = officeScene(state);
    expect(scene.agents.filter(agent => agent.id.startsWith("resident:"))).toHaveLength(4);
    const capacity = scene.agents.filter(agent => agent.selectable === false);
    expect(capacity).toHaveLength(state.busyClerkCount);
    expect(capacity.filter(agent => agent.color === scientificPalette.neutral)).toHaveLength(state.parameters.clerkCount);
    expect(capacity.filter(agent => agent.color === scientificPalette.unavailable)).toHaveLength(state.busyClerkCount - state.parameters.clerkCount);
    expect(capacity.every(agent => agent.filled !== false)).toBe(true);
    expect(scene.description).toContain("Residents in service: 3 items");
    expect(scene.description).toContain("Clerk capacity: 3 of 1 seats; 2 excess above capacity");
    expect(state).toEqual(before);
    expect(office.read()).toEqual(before);
  });

  test("charging scene follows Resource priority order and keeps cancellations separate", () => {
    const charging = createCharging({ chargerCount: 1 });
    charging.addVehicle(-1);
    const state = charging.read();
    const scene = chargingScene(state);
    const priority = scene.agents.find(agent => agent.id === "vehicle:4")!;
    const ordinary = scene.agents.find(agent => agent.id === "vehicle:2")!;
    expect(priority.x).toBeLessThan(ordinary.x);
    expect(scene.agents.filter(agent => agent.color === scientificPalette.waiting).map(agent => agent.id))
      .toEqual(state.waitingVehicles.map(number => `vehicle:${number}`));
    expect(priority.shape).toBe("diamond");
    expect(ordinary.shape).toBe("rectangle");
    expect(scene.agents.filter(agent => agent.id === priority.id)).toHaveLength(1);
    expect(scene.agents.filter(agent => agent.selectable !== false)).toHaveLength(state.vehicles.length);
    charging.abandonWaiting();
    const cancelled = chargingScene(charging.read()).agents.find(agent => agent.id === "vehicle:2")!;
    expect(cancelled.color).toBe(scientificPalette.unavailable);
    expect(charging.read().activeVehicleCount).toBe(1);
  });

  test("buffer shows bounded slots, accepted stock and blocked puts without invented crates", () => {
    const buffer = createBuffer();
    buffer.advance(3);
    const full = bufferScene(buffer.read());
    const capacity = full.agents.filter(agent => agent.selectable === false);
    expect(capacity).toHaveLength(buffer.read().parameters.capacity);
    expect(capacity.filter(agent => agent.filled !== false)).toHaveLength(buffer.read().storedLotCount);
    expect(full.description).toContain("Store capacity: 2 of 2 crates");
    expect(full.agents.filter(agent => agent.id.startsWith("crate:"))).toHaveLength(3);
    expect(full.agents.find(agent => agent.id === "crate:3")!.color).toBe(scientificPalette.waiting);
    buffer.advance();
    const admitted = bufferScene(buffer.read());
    expect(admitted.agents.find(agent => agent.id === "crate:3")!.color).toBe(scientificPalette.active);
    expect(admitted.agents.find(agent => agent.id === "crate:1")!.color).toBe(scientificPalette.completed);
  });

  test("bus diagram preserves every actual edge and moves buses along the weighted route", () => {
    const buses = createBuses();
    const initial = busScene(buses.read());
    buses.advance(2);
    const traveling = busScene(buses.read());
    expect(traveling.segments).toHaveLength(3);
    expect(traveling.labels!.map(label => label.text)).toEqual(expect.arrayContaining(["2", "3", "8"]));
    expect(traveling.agents.find(agent => agent.id === "bus:1")!.y)
      .toBeGreaterThan(initial.agents.find(agent => agent.id === "bus:1")!.y);
    buses.advance(3);
    expect(busScene(buses.read()).description).toContain("1 waiting");
    expect(busScene(buses.read()).agents.filter(agent => agent.id.startsWith("berth:"))).toHaveLength(1);
  });

  test("parcel scene keeps a returning van occupied and preserves all parcel identities", () => {
    const parcels = createParcels();
    parcels.advance(3);
    const state = parcels.read();
    const snapshot = structuredClone(state);
    const scene = parcelScene(state);
    expect(scene.agents.filter(agent => agent.id.startsWith("parcel:"))).toHaveLength(2);
    expect(scene.agents.find(agent => agent.id === "van")!.shape).toBe("triangle");
    expect(scene.description).toContain("returning");
    expect(scene.description).toContain("1 van occupied");
    expect(scene.segments).toHaveLength(3);
    expect(parcels.read()).toEqual(snapshot);
    parcels.advance(2);
    expect(parcelScene(parcels.read()).description).toContain("1 van occupied");
  });

  test("maximum setup populations stay complete and inside their diagram bounds", () => {
    const office = createOffice({ residentCount: 100, clerkCount: 10 });
    const charging = createCharging({ vehicleCount: 100, chargerCount: 10 });
    const buffer = createBuffer({ lotCount: 100, capacity: 20 });
    const buses = createBuses({ busCount: 30, berthCount: 5 });
    const parcels = createParcels({ parcelCount: 30, depotCapacity: 10 });
    office.setClerks(1);
    charging.setChargers(1);
    buffer.advance(100);
    buses.advance(2);
    parcels.advance(100);
    const scenes: SpatialData[] = [officeScene(office.read()), chargingScene(charging.read()),
      bufferScene(buffer.read()), busScene(buses.read()), parcelScene(parcels.read())];
    for (const scene of scenes) {
      expect(new Set(scene.agents.map(agent => agent.id)).size).toBe(scene.agents.length);
      for (const agent of scene.agents) {
        expect(Math.abs(agent.x) + (agent.extent?.width ?? 0) / 2).toBeLessThanOrEqual(scene.width / 2);
        expect(Math.abs(agent.y) + (agent.extent?.height ?? 0) / 2).toBeLessThanOrEqual(scene.height / 2);
      }
    }
    expect(scenes[0]!.agents.filter(agent => agent.id.startsWith("resident:"))).toHaveLength(100);
    expect(scenes[1]!.agents.filter(agent => agent.id.startsWith("vehicle:"))).toHaveLength(100);
    expect(scenes[2]!.agents.filter(agent => agent.id.startsWith("crate:"))).toHaveLength(buffer.read().producedLotCount);
    expect(scenes[3]!.agents.filter(agent => agent.id.startsWith("bus:"))).toHaveLength(30);
    expect(scenes[4]!.agents.filter(agent => agent.id.startsWith("parcel:"))).toHaveLength(30);
  });
});

{
  function withoutIdentities(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(withoutIdentities);
    if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value)
      .filter(([key]) => !["id", "from", "to"].includes(key)).map(([key, entry]) => [key, withoutIdentities(entry)]));
    return value;
  }

  describe("mechanism-specific social visual projections", () => {
    test("housing shows the actual Resource reservations moving from queue into available slots", () => {
      const instance = createHousing({ applicantCount: 5, slotCount: 2 });
      const before = instance.read();
      const initial = housingData(before);
      expect(initial.cells?.length).toBe(2);
      expect(initial.agents.filter(person => person.x > -3 && person.x < 5).length).toBe(2);
      expect(initial.agents.filter(person => person.x < -3).length).toBe(3);
      instance.moveOut();
      const after = instance.read();
      const changed = housingData(after);
      expect(after.occupiedSlotCount).toBe(2);
      expect(after.waitingHouseholdCount).toBe(2);
      expect(changed.agents.filter(person => person.x > 5).length).toBe(1);
      expect(instance.read()).toEqual(after);
    });

    test("cohort stage changes visibly cross the road without inventing intermediate motion", () => {
      const instance = createCrossing({ pedestrianCount: 4 });
      const initial = crossingData(instance.read());
      expect(initial.agents.slice(0, 4).every(person => person.x < -3)).toBe(true);
      instance.advance(4);
      const crossing = crossingData(instance.read());
      expect(crossing.agents.slice(0, 4).every(person => Math.abs(person.x) < 1)).toBe(true);
      instance.advance();
      expect(crossingData(instance.read()).agents.slice(0, 4).every(person => person.x > 3)).toBe(true);
    });

    test("recycling colors change with adoption while ring layout stays fixed and seeded reads stay inert", () => {
      const visible = createRecycling({ householdCount: 6, influence: 1, seed: 17 });
      const baseline = createRecycling({ householdCount: 6, influence: 1, seed: 17 });
      const initial = recyclingNodes(visible.read());
      const initialColors = initial.map(node => node.color);
      for (let step = 0; step < 6; step += 1) {
        const before = visible.read();
        recyclingNodes(before);
        recyclingNodes(before);
        expect(visible.read()).toEqual(before);
        visible.advance(); baseline.advance();
      }
      const final = recyclingNodes(visible.read());
      expect(final.map(node => node.position)).toEqual(initial.map(node => node.position));
      expect(final.map(node => node.color)).not.toEqual(initialColors);
      expect(withoutIdentities(visible.read())).toEqual(withoutIdentities(baseline.read()));
    });

    test("zoning depicts exactly the completed capacity, leaving pending runs unbuilt", () => {
      const instance = createZoning({ parcelCount: 5, seed: 17 });
      const before = instance.read();
      const initial = zoningData(before);
      expect(initial.agents.length).toBe(6);
      expect(before.runPlan.map(run => run.cap)).toEqual([2, 2, 2, 4, 4, 4]);
      expect(before.runPlan.every(run => Object.isFrozen(run))).toBe(true);
      expect(instance.read().runPlan).not.toBe(before.runPlan);
      expect(initial.cells?.filter(cell => cell.id.startsWith("view:slot:")).length).toBe(0);
      instance.advance(2);
      const state = instance.read();
      const visual = zoningData(state);
      expect(visual.cells?.filter(cell => cell.id.startsWith("view:slot:")).length)
        .toBe(state.outcomes.reduce((sum, outcome) => sum + outcome.slotCount, 0));
      expect(instance.read()).toEqual(state);
    });

    test("zoning projection reads planned scenario metadata rather than guessing replication boundaries", () => {
      const state = createZoning({ parcelCount: 2 }).read();
      const reordered = { ...state, runPlan: [state.runPlan[3]!, state.runPlan[0]!] };
      const visual = zoningData(reordered);
      expect(visual.agents.map(agent => agent.label)).toEqual([
        "Run 1 · cap 4 · pending", "Run 2 · cap 2 · pending",
      ]);
      expect(visual.agents.length).toBe(reordered.runPlan.length);
      expect(state.runPlan.map(run => run.cap)).toEqual([2, 2, 2, 4, 4, 4]);
    });

    test("membership positions are presentation-only and reassignment changes real edges", () => {
      const instance = createMembership({ residentCount: 4 });
      const state = instance.read();
      const initial = membershipNodes(state);
      expect(initial.filter(node => node.position?.x === 0).length).toBe(4);
      expect(initial.filter(node => node.position?.x === -170).length).toBe(2);
      expect(initial.filter(node => node.position?.x === 170).length).toBe(2);
      instance.reassign(0);
      const changed = instance.read();
      expect(changed.people[0]?.workplace).not.toBe(state.people[0]?.workplace);
      expect(membershipNodes(changed)).toEqual(initial);
      expect(changed.edges).not.toEqual(state.edges);
      expect(instance.read()).toEqual(changed);
    });
  });
}

/// <reference lib="dom" />

describe("chart authoring data and geometry", () => {
  test("first-seen categories share grouped positions without imputing missing observations", () => {
    const data = prepareChartData("bar", [
      { label: "First", color: "#123456", points: [{ x: "B", y: -3 }, { x: "A", y: 0 }] },
      { label: "Second", points: [{ x: "A", y: 7 }, { x: "C", y: 2 }] },
    ]);
    expect(data.categories).toEqual(["B", "A", "C"]);
    expect(data.series.map(line => line.points.length)).toEqual([2, 2]);
    expect(data.series[0]!.color).toBe("#123456");
    const geometry = chartGeometry(data);
    const first = geometry.bar(data.series[0]!.points[1]!, 0);
    const second = geometry.bar(data.series[1]!.points[0]!, 1);
    expect(first.x + first.width).toBeLessThanOrEqual(second.x);
    expect(first.height).toBe(0);
    expect(data.series[1]!.points.some(point => point.category === "B")).toBe(false);
    expect(data.series[0]!.points.some(point => point.category === "C")).toBe(false);
  });

  test("negative and positive values extend in opposite directions from zero", () => {
    const data = prepareChartData("bar", [{ label: "Signed", points: [{ x: "negative", y: -4 }, { x: "positive", y: 6 }] }]);
    const geometry = chartGeometry(data);
    const negative = geometry.bar(data.series[0]!.points[0]!, 0);
    const positive = geometry.bar(data.series[0]!.points[1]!, 0);
    expect(negative.y).toBe(geometry.y(0));
    expect(negative.y + negative.height).toBeCloseTo(geometry.y(-4));
    expect(positive.y).toBe(geometry.y(6));
    expect(positive.y + positive.height).toBeCloseTo(geometry.y(0));
    expect(negative.height).toBeGreaterThan(0);
    expect(positive.height).toBeGreaterThan(0);
  });

  test("mixed x modes across all series and duplicate categories reject", () => {
    expect(() => prepareChartData("bar", [
      { label: "Number", points: [{ x: 1, y: 2 }] },
      { label: "Category", points: [{ x: "one", y: 3 }] },
    ])).toThrow(TypeError);
    expect(() => prepareChartData("bar", [{ label: "Duplicate", points: [{ x: "one", y: 2 }, { x: "one", y: 3 }] }])).toThrow(TypeError);
    expect(() => prepareChartData("bar", [
      { label: "First", points: [{ x: "one", y: 2 }] },
      { label: "Second", points: [{ x: "one", y: 3 }] },
    ])).not.toThrow();
  });

  test("empty categorical input invents no categories or samples and leaves finite geometry", () => {
    const data = prepareChartData("bar", [{ label: "Empty", points: [] }]);
    expect(data.categories).toEqual([]);
    expect(data.series[0]!.points).toEqual([]);
    const geometry = chartGeometry(data);
    expect(Number.isFinite(geometry.x(0))).toBe(true);
    expect(Number.isFinite(geometry.y(0))).toBe(true);
  });

  test("numeric-coordinate bars retain coordinates, repeated positions and finite filtering", () => {
    const source = [
      { label: "Numeric", points: [{ x: -2, y: -3 }, { x: 8, y: 5 }, { x: 8, y: 2 }, { x: NaN, y: 4 }, { x: 1, y: Infinity }] },
    ];
    const data = prepareChartData("bar", source);
    expect(data.categorical).toBe(false);
    expect(data.series[0]!.points).toEqual([{ x: -2, y: -3 }, { x: 8, y: 5 }, { x: 8, y: 2 }]);
    expect([data.minX, data.maxX, data.minY, data.maxY]).toEqual([-2, 8, -3, 5]);
    const geometry = chartGeometry(data);
    const negative = geometry.bar(data.series[0]!.points[0]!, 0);
    expect(negative.x + negative.width / 2).toBe(geometry.x(-2));
    expect(negative.height).toBeGreaterThan(0);
    expect(source[0]!.points).toHaveLength(5);
  });

  test("line and scatter use unchanged finite numeric point order", () => {
    const input = [{ label: "Numbers", points: [{ x: 5, y: 2 }, { x: 1, y: -1 }, { x: Infinity, y: 3 }] }];
    for (const mode of ["line", "scatter"] as const) {
      expect(prepareChartData(mode, input).series[0]!.points).toEqual([{ x: 5, y: 2 }, { x: 1, y: -1 }]);
    }
  });
  test("responsive plot coordinates fit CSS-sized SVG units while preserving signed groups", () => {
    const data = prepareChartData("bar", [
      { label: "X", points: [{ x: "West", y: -1 }, { x: "East", y: 1 }] },
      { label: "Y", points: [{ x: "West", y: -1 }, { x: "East", y: 1 }] },
    ]);
    for (const width of [280, 366, 640, 1000]) {
      const geometry = chartGeometry(data, 64, width, 134);
      const west = geometry.bar(data.series[0]!.points[0]!, 0);
      const neighboringWest = geometry.bar(data.series[1]!.points[0]!, 1);
      expect(west.x).toBeGreaterThanOrEqual(64);
      expect(west.x + west.width).toBeLessThanOrEqual(neighboringWest.x);
      expect(neighboringWest.x + neighboringWest.width).toBeLessThan(width - 14);
      expect(west.y).toBe(geometry.y(0));
      expect(west.y + west.height).toBe(134);
      expect(geometry.y(1)).toBe(14);
    }
    expect(data.series[0]!.points).toEqual([{ x: 0, y: -1, category: "West" }, { x: 1, y: 1, category: "East" }]);
  });

  test("axis ticks use rounded steps that cover the data and readable precision", () => {
    expect(niceTicks(0, 0.46, 5)).toMatchObject({ min: 0, max: 0.5, step: 0.1 });
    expect(niceTicks(-3, 5, 4).values).toEqual([-4, -2, 0, 2, 4, 6]);
    expect(niceTicks(0, 0.46, 5).values).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5]);
    expect(niceTicks(0, 16899, 6)).toMatchObject({ min: 0, max: 20000, step: 5000 });
    expect(niceTicks(0, 2, 5, 1).values).toEqual([0, 1, 2]);
    expect(tickText(0.30000000000000004, 0.1)).toBe("0.3");
    expect(tickText(16000, 2000)).toBe("16000");
    expect(tickText(1_200_000, 200_000)).toBe("1.2M");
  });

  test("flat or empty data keeps a unit span and numeric bars share the smallest bin spacing", () => {
    expect(prepareChartData("line", [{ label: "Flat", points: [{ x: 0, y: 0 }] }])).toMatchObject({ minY: 0, maxY: 1 });
    const flat = prepareChartData("line", [{ label: "Luminosity", points: [{ x: 0, y: 0.8 }, { x: 5, y: 0.8 }] }]);
    expect(flat.minY).toBeCloseTo(0.4);
    expect(flat.maxY).toBeCloseTo(1.2);
    const prices = prepareChartData("line", [{ label: "Price", points: [{ x: 10, y: 16 }, { x: 20, y: 17.5 }] }]);
    expect([prices.minX, prices.maxX, prices.minY, prices.maxY]).toEqual([10, 20, 16, 17.5]);
    const counts = prepareChartData("bar", [{ label: "Counts", points: [{ x: "A", y: 4 }, { x: "B", y: 9 }] }]);
    expect([counts.minY, counts.maxY]).toEqual([0, 9]);
    const dodged = prepareChartData("bar", [
      { label: "First", points: [{ x: 1, y: 2 }] },
      { label: "Second", points: [{ x: 1, y: 3 }] },
    ]);
    const geometry = chartGeometry(dodged);
    const first = geometry.bar(dodged.series[0]!.points[0]!, 0);
    const second = geometry.bar(dodged.series[1]!.points[0]!, 1);
    expect(first.x + first.width).toBeLessThanOrEqual(second.x + 1e-9);
    expect(numericSpacing(prepareChartData("bar", [{ label: "Bins", points: [{ x: 0, y: 1 }, { x: 2, y: 3 }, { x: 3, y: 1 }] }]))).toBe(1);
  });
});

{
  // Fixed geometry fixtures specify actual painted bounds, not a second renderer.
  const scene = { width: 100, height: 50 };
  const buffer = { width: 400, height: 200 };
  const rectangle: SpatialAgent = { id: "slot", x: 0, y: 0, shape: "rectangle", extent: { width: 10, height: 4 } };

  describe("flat scene geometry", () => {
    test("normal projections retain original canvas coordinates and CSS sizing", () => {
      expect(canvasPoint({ x: -25, y: 10 }, scene, buffer)).toEqual({ x: 100, y: 60 });
      expect(symbolDimensions(rectangle, scene, buffer, 2)).toEqual({ width: 40, height: 16 });
      expect(symbolDimensions({ id: "person", x: 0, y: 0 }, scene, buffer, 1)).toEqual({ width: 8, height: 8 });
      expect(symbolDimensions({ id: "person", x: 0, y: 0 }, scene, buffer, 2)).toEqual({ width: 16, height: 16 });
    });
    test("subpixel CSS symbols use the painted two-buffer-pixel minimum", () => {
      const dot: SpatialAgent = { id: "dot", x: 0, y: 0, size: 0.1 };
      for (const ratio of [1, 2]) {
        expect(isPointInSceneSymbol(dot, 0.24, 0, scene, buffer, ratio)).toBe(true);
        expect(isPointInSceneSymbol(dot, 0.26, 0, scene, buffer, ratio)).toBe(false);
      }
    });
    test("rectangle rotation and nonuniform rounded buffers match painted axes", () => {
      const rotated = { ...rectangle, heading: 90 };
      expect(isPointInSceneSymbol(rotated, 0, 4.9, scene, buffer, 1)).toBe(true);
      expect(isPointInSceneSymbol(rotated, 0, 5.1, scene, buffer, 1)).toBe(false);
      const rounded = { width: 401, height: 199 };
      expect(isPointInSceneSymbol(rectangle, 4.99, 1.99, scene, rounded, 1)).toBe(true);
      expect(isPointInSceneSymbol(rectangle, 5.01, 0, scene, rounded, 1)).toBe(false);
    });
    test("triangle and diamond picking exclude unpainted bounding-box corners", () => {
      const marker: SpatialAgent = { id: "direction", x: 0, y: 0, size: 20, shape: "triangle" };
      expect(isPointInSceneSymbol(marker, 0, 2.4, scene, buffer, 1)).toBe(true);
      expect(isPointInSceneSymbol(marker, 1.7, 2.4, scene, buffer, 1)).toBe(false);
      expect(isPointInSceneSymbol({ ...marker, shape: "diamond" }, 2, 2, scene, buffer, 1)).toBe(false);
    });
    test("finite scene inputs cannot publish overflowing canvas transformations", () => {
      const data: SpatialDataUi = { width: 1, height: 1, agents: [{ id: "far", x: Number.MAX_VALUE, y: 0 }] };
      expect(() => validateCanvasGeometry(data, buffer, 1)).toThrow(RangeError);
      expect(() => symbolRotation({ id: "spin", x: 0, y: 0, heading: Number.MAX_VALUE })).toThrow(RangeError);
      expect(() => symbolDimensions({ ...rectangle, extent: { width: Number.MAX_VALUE, height: 1 } }, { width: 0.1, height: 1 }, buffer, 1)).toThrow(RangeError);
    });
    test("buffer dimensions reject DOM unsigned-long wrapping before publication", () => {
      for (const dimension of [0, -1, 0.5, 2 ** 32, 400 * 2 ** 32, Number.MAX_VALUE, Infinity, NaN]) {
        expect(() => validateBufferDimensions({ width: dimension, height: 1 })).toThrow(RangeError);
        expect(() => validateBufferDimensions({ width: 1, height: dimension })).toThrow(RangeError);
      }
      validateBufferDimensions({ width: 1, height: 0xffffffff });
      validateBufferDimensions(buffer);
    });
    test("geometry validation leaves the detached projection untouched", () => {
      const data: SpatialDataUi = { ...scene, agents: [rectangle], labels: [{ x: 0, y: 0, text: "Slots" }] };
      const before = structuredClone(data);
      validateCanvasGeometry(data, buffer, 2);
      expect(data).toEqual(before);
    });
  });
}

{
  const selectable = (rows: readonly CollectionRow[]) => collectionDiagram(rows).agents.filter(agent => agent.selectable !== false);

  describe("public collection diagrams", () => {
    test("identified item order, colors and detached output have one clear owner", () => {
      const rows: CollectionRow[] = [{ id: "queue", label: "Canonical queue", kind: "items", order: "supplied", color: scientificPalette.waiting,
        items: [{ id: "person:3", shape: "diamond" }, { id: "person:1", color: scientificPalette.active }] },
      { id: "done", label: "Completed", kind: "items", items: [] }];
      const before = structuredClone(rows);
      const scene = collectionDiagram(rows);
      expect(scene.agents.map(agent => agent.id)).toEqual(["person:3", "person:1"]);
      expect(scene.agents.map(agent => agent.color)).toEqual([scientificPalette.waiting, scientificPalette.active]);
      expect(scene.agents[0]!.shape).toBe("diamond");
      expect(scene.description).toContain("supplied order");
      expect(scene.description).toContain("Completed: 0");
      Object.assign(scene.agents[0]!, { color: "changed" });
      expect(rows).toEqual(before);
      expect(collectionDiagram(rows).agents[0]!.color).toBe(scientificPalette.waiting);
    });

    test("counts and capacity are exact quantities, not fake selected occupants", () => {
      for (const [used, capacity] of [[0, 0], [2, 1], [2.5, 2], [Number.MAX_VALUE, 0], [1e-300, Number.MAX_VALUE]]) {
        const scene = collectionDiagram([{ id: "capacity", label: "Allocation", kind: "capacity", used: used!, capacity: capacity!, unit: "allocation units" }]);
        expect(scene.description).toContain(String(used));
        expect(scene.description).toContain(String(capacity));
        expect(scene.description).toContain("allocation units");
        expect(scene.agents.every(agent => agent.selectable === false)).toBe(true);
        expect(scene.agents.every(agent => Number.isFinite(agent.x) && Number.isFinite(agent.y))).toBe(true);
        expect(scene.agents.length).toBeLessThanOrEqual(32);
        if (used! > capacity!) expect(scene.description).toContain("excess");
      }
      const count = collectionDiagram([{ id: "count", label: "Count", kind: "count", itemCount: Number.MAX_SAFE_INTEGER }]);
      expect(count.description).toContain(String(Number.MAX_SAFE_INTEGER));
      expect(count.agents).toEqual([]);
      expect(collectionDiagram([])).toEqual({ width: 1, height: 1, agents: [], labels: [], showLabels: false, description: "No collections" });
    });

    test("large collections retain every identity and finite bounded coordinates", () => {
      const items = Array.from({ length: 1200 }, (_, index) => ({ id: `item:${index}` }));
      const scene = collectionDiagram([{ id: "all", label: "Every identified item remains inspectable", kind: "items", items }]);
      expect(scene.agents.map(agent => agent.id)).toEqual(items.map(item => item.id));
      expect(scene.agents.every(agent => Math.abs(agent.x) < scene.width / 2 && Math.abs(agent.y) < scene.height / 2)).toBe(true);
      expect(scene.labels!.every(label => label.text.length <= 24)).toBe(true);
      expect(scene.width).toBeGreaterThan(0); expect(scene.height).toBeGreaterThan(0);
    });

    test("invalid ranges, combinations, duplicate identities and unknown fields reject", () => {
      for (const count of [-1, 0.1, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])
        expect(() => collectionDiagram([{ id: "n", label: "Count", kind: "count", itemCount: count }])).toThrow(RangeError);
      const invalid: unknown[] = [null, {}, [null], [{ id: "n", label: "Count", kind: "count", itemCount: "1" }],
        [{ id: "n", label: "Count", kind: "count", itemCount: 1, items: undefined }],
        [{ id: "n", label: "Items", kind: "items", items: [], order: "fifo" }],
        [{ id: "n", label: "Items", kind: "items", items: [{ id: "i", shape: "hexagon" }] }],
        [{ id: "n", label: "Items", kind: "items", items: [], x: 1 }],
        [{ id: "n", label: "Capacity", kind: "capacity", used: 0, capacity: 0, unit: "" }]];
      for (const value of invalid) expect(() => collectionDiagram(value as never)).toThrow(TypeError);
      expect(() => collectionDiagram([{ id: "same", label: "One", kind: "count", itemCount: 1 }, { id: "same", label: "Two", kind: "count", itemCount: 2 }])).toThrow(RangeError);
      expect(() => selectable([{ id: "one", label: "One", kind: "items", items: [{ id: "same" }] }, { id: "two", label: "Two", kind: "items", items: [{ id: "same" }] }])).toThrow(RangeError);
      const capacity: CollectionRow = { id: "capacity", label: "Capacity", kind: "capacity", used: 1, capacity: 2, unit: "units" };
      const collision = collectionDiagram([capacity]).agents[0]!.id;
      expect(() => collectionDiagram([capacity, { id: "people", label: "People", kind: "items", items: [{ id: collision }] }])).toThrow(RangeError);
    });

    test("accessors never run, even inherited fields or array decorations", () => {
      let reads = 0;
      const getter = { get id() { reads++; return "id"; }, label: "Count", kind: "count", itemCount: 1 };
      expect(() => collectionDiagram([getter] as never)).toThrow(TypeError);
      const inherited = Object.create({ get id() { reads++; return "id"; } });
      Object.assign(inherited, { label: "Count", kind: "count", itemCount: 1 });
      expect(() => collectionDiagram([inherited] as never)).toThrow(TypeError);
      const input: unknown[] = [];
      Object.defineProperty(input, "0", { get() { reads++; return getter; } });
      expect(() => collectionDiagram(input as never)).toThrow(TypeError);
      const decorated: unknown[] = [];
      Object.defineProperty(decorated, "map", { value() { reads++; return []; } });
      expect(() => collectionDiagram(decorated as never)).toThrow(TypeError);
      expect(reads).toBe(0);
    });
  });
}
