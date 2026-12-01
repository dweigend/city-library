/** Synthetic charging sessions; duration is an input, not a battery model. */
import { Agenda, Resource } from "city-library";
import type { Definition, Inputs } from "../definition.ts";
import { parseParameters, validateStepCount } from "../parameters.ts";

export interface ChargingParameters { chargerCount: number; sessionMinutes: number; vehicleCount: number }
export const inputs: Inputs<ChargingParameters> = {
  chargerCount: { kind: "number", default: 2, min: 1, max: 10, integer: true },
  sessionMinutes: { kind: "number", default: 2, min: 1, max: 30, integer: true },
  vehicleCount: { kind: "number", default: 3, min: 0, max: 100, integer: true },
};
const vehicleArchiveLimit = 1000;

export function create(options: Partial<ChargingParameters> = {}) {
  let settings = parseParameters(inputs, options);
  const agenda = Agenda.create<{ vehicle: number; kind: "finish" | "abandon" }>();
  const chargers = Resource.create<number>({ capacity: settings.chargerCount, policy: "priority" });
  type Vehicle = { number: number; priority: number; duration: number; started?: number; finished?: number; ticket: ReturnType<typeof chargers.request> };
  const activeVehicles = new Map<number, Vehicle>();
  const archivedVehicles: Vehicle[] = [];
  let nextVehicleNumber = 1;
  let completedVehicleCount = 0;
  const history: { x: number; y: number }[] = [];
  let abandoned = 0;
  function startGranted() {
    for (const vehicle of activeVehicles.values()) {
      if (vehicle.ticket.status !== "granted" || vehicle.started !== undefined) continue;
      vehicle.started = agenda.time;
      agenda.add({ at: agenda.time + vehicle.duration, data: { kind: "finish", vehicle: vehicle.number } });
    }
  }
  function addVehicle(priority = 0) {
    if (!Number.isSafeInteger(priority)) throw new RangeError("Priority must be a safe integer.");
    const number = nextVehicleNumber++;
    activeVehicles.set(number, { number, priority, duration: settings.sessionMinutes * (number === 2 ? 2 : 1), ticket: chargers.request({ owner: number, priority }) });
    startGranted();
  }
  function archive(vehicle: Vehicle) {
    activeVehicles.delete(vehicle.number);
    archivedVehicles.push(vehicle);
    if (archivedVehicles.length > vehicleArchiveLimit) archivedVehicles.shift();
  }
  for (let index = 0; index < settings.vehicleCount; index += 1) addVehicle();
  return {
    addVehicle,
    abandonWaiting() {
      const vehicle = activeVehicles.values().find((candidate) => candidate.ticket.status === "waiting");
      if (!vehicle) return;
      chargers.cancel(vehicle.ticket);
      abandoned += 1;
      archive(vehicle);
      startGranted();
    },
    setChargers(capacity: number) {
      const next = parseParameters(inputs, { ...settings, chargerCount: capacity });
      chargers.setCapacity(capacity, { occupied: "retain" });
      settings = next;
      startGranted();
    },
    advance(stepCount = 1) {
      validateStepCount(stepCount);
      for (let step = 0; step < stepCount; step += 1) {
        const until = agenda.time + 1;
        for (let events = 0; ; events += 1) {
          if (events >= 10_000) throw new RangeError("Charging event budget exhausted.");
          const event = agenda.next({ until });
          if (!event) break;
          const vehicle = activeVehicles.get(event.data.vehicle)!;
          vehicle.finished = agenda.time;
          chargers.release(vehicle.ticket);
          completedVehicleCount++;
          archive(vehicle);
          startGranted();
        }
        history.push({ x: agenda.time, y: chargers.used });
        if (history.length > 1000) history.shift();
      }
    },
    read() {
      const vehicles = [...archivedVehicles, ...activeVehicles.values()].sort((a, b) => a.number - b.number);
      return {
        tick: agenda.time, parameters: { ...settings }, activeVehicleCount: chargers.used,
        waitingVehicleCount: chargers.waiting.length, completedVehicleCount, abandoned,
        vehicles: vehicles.map((vehicle) => ({ number: vehicle.number, duration: vehicle.duration, started: vehicle.started ?? -1, finished: vehicle.finished ?? -1, status: vehicle.ticket.status, priority: vehicle.priority })),
        waitingVehicles: chargers.waiting.map((request) => request.owner),
        history: history.map((point) => ({ ...point })),
      };
    },
  };
}
export const model = { title: "EV Charging Queue", description: "Electric vehicles wait for a limited number of chargers; priority users go first and some leave early.", inputs, create } satisfies Definition<ChargingParameters, ReturnType<typeof create>>;
