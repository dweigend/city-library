/** Wilensky (1997), CC BY-NC-SA 3.0; see NOTICE.md. Static native terrain: data/terrain.json. */
import { Agent, Grid, Random, World, geometry } from "city-library";
import terrain from "./data/terrain.json";
import type { Definition, Inputs } from "../definition.ts";
import { parseParameters, validateStepCount } from "../parameters.ts";

export interface Parameters {
  seed: number;
  mammothCount: number;
  humanCount: number;
  mammothBirthRate: number;
  humanBirthRate: number;
  mammothSpeed: number;
  humanSpeed: number;
  oddsOfKilling: number;
  climateChangeDecayChance: number;
}
export const inputs: Inputs<Parameters> = {
  seed: { kind: "number", default: 1, min: 0, max: 4294967295, integer: true },
  mammothCount: {
    kind: "number",
    default: 900,
    min: 0,
    max: 2000,
    integer: true,
  },
  humanCount: {
    kind: "number",
    default: 50,
    min: 0,
    max: 100,
    integer: true,
  },
  mammothBirthRate: { kind: "number", default: 2, min: 0, max: 10 },
  humanBirthRate: { kind: "number", default: 10, min: 0, max: 20 },
  mammothSpeed: { kind: "number", default: 0.2, min: 0, max: 1 },
  humanSpeed: { kind: "number", default: 0.3, min: 0, max: 1 },
  oddsOfKilling: { kind: "number", default: 12, min: 1, max: 97 },
  climateChangeDecayChance: {
    kind: "number",
    default: 0.003,
    min: 0,
    max: 100,
  },
};
type Resident = Agent<{
  group: "mammoth" | "human";
  age: number;
  settled: boolean;
}>;
type Terrain = "land" | "ocean" | "changed";
export function create(options: Partial<Parameters> = {}) {
  let settings = parseParameters(inputs, options);
  const random = Random.create({ seed: settings.seed });
  // source model centers0..96 become City Library centers-48..48; no runtime image conversion.
  const world = World.create({ x: 97, y: 97, boundary: "hard" }, { random });
  const grid = Grid.create(world.space!, {
    state: { terrain: "ocean" as Terrain },
  });
  world.add(grid);
  let humanKilledMammothCount = 0;
  let climateKilledMammothCount = 0;
  const history: {
    tick: number;
    mammothCount: number;
    humanCount: number;
    hunting: number;
    climate: number;
  }[] = [];
  const population = (group?: Resident["group"]) =>
    (world.agents as readonly Resident[]).filter(
      (a) => group === undefined || a.group === group,
    );
  function record() {
    history.push({
      tick: world.tick.value,
      mammothCount: population("mammoth").length,
      humanCount: population("human").length,
      hunting: humanKilledMammothCount,
      climate: climateKilledMammothCount,
    });
    if (history.length > 1001) history.splice(1, 1);
  }
  function setup() {
    world.delete(world.agents);
    world.tick.reset();
    random.reseed(settings.seed);
    history.length = 0;
    humanKilledMammothCount = 0;
    climateKilledMammothCount = 0;
    for (const field of grid.fields)
      field.terrain =
        terrain.rows[field.y + 48]![field.x + 48] === "1" ? "land" : "ocean";
    for (const group of ["mammoth", "human"] as const) {
      const count =
        group === "mammoth"
          ? settings.mammothCount
          : settings.humanCount;
      const eligible = grid.fields.filter(
        (field) =>
          field.terrain === "land" &&
          (group === "mammoth" || field.x + 48 <= 10),
      );
      for (let i = 0; i < count; i++) {
        const field = random.sample(eligible)[0]!;
        world.add(
          Agent.create(
            {
              group,
              age: random.number({
                max: (group === "mammoth" ? 30 : 50) * 12,
                integer: true,
              }),
              settled: false,
            },
            {
              position: { x: field.x, y: field.y },
              orientation: {
                heading:
                  group === "human"
                    ? -5 + random.number({ max: 10, integer: true })
                    : random.number({ max: 360, integer: true }),
              },
            },
          ),
        );
      }
    }
    record();
  }
  function hasLandAhead(resident: Resident, distance: number): boolean {
    const forward = geometry.direction({ heading: resident.heading });
    const field = grid.fieldAt({
      x: resident.x + distance * forward.x,
      y: resident.y + distance * forward.y,
    });
    return field !== undefined && field.terrain !== "ocean";
  }
  function move(resident: Resident, distance: number) {
    resident.rotate(random.number({ max: 30, integer: true }));
    resident.rotate(-random.number({ max: 30, integer: true }));
    const turn = random.sample([-10, 10])[0]!;
    let attempts = 0;
    while (!hasLandAhead(resident, distance)) {
      resident.rotate(turn);
      // The original loops forever if no direction can reach land. Expose a bounded error.
      if (++attempts >= 36)
        throw new RangeError(
          "No land-ahead heading in one complete source turning cycle.",
        );
    }
    resident.move(distance);
  }
  function reproduce(resident: Resident, minAge: number, birthRate: number) {
    if (
      resident.age >= minAge &&
      random.number({ max: 100, integer: true }) < birthRate
    ) {
      const child = resident.copy();
      world.add(child);
      child.age = 0;
      if (child.group === "human") child.settled = false;
    }
  }
  function density(resident: Resident): number {
    const here = grid.fieldAt(resident)!;
    const fields = [here, ...grid.neighbors(here, { neighborhood: "moore" })];
    return (
      population(resident.group).filter((a) =>
        fields.includes(grid.fieldAt(a)!),
      ).length / 9
    );
  }
  function climateChange() {
    const land = grid.fields.filter((field) => field.terrain === "land");
    for (const field of random.sample(land, {
      sampleCount: land.length,
      algorithm: "fisher-yates-descending",
    })) {
      if (random.number() * 100 < settings.climateChangeDecayChance)
        field.terrain = "changed";
    }
  }
  function mammothsAct() {
    const mammoths = population("mammoth");
    for (const mammoth of random.sample(mammoths, {
      sampleCount: mammoths.length,
      algorithm: "fisher-yates-descending",
    })) {
      move(mammoth, settings.mammothSpeed);
      reproduce(mammoth, 3 * 12, settings.mammothBirthRate);
    }
  }
  function humansAct() {
    const humans = population("human");
    for (const human of random.sample(humans, {
      sampleCount: humans.length,
      algorithm: "fisher-yates-descending",
    })) {
      const nearby = human.neighbors({
        source: population("mammoth"),
        radius: 5,
      });
      if (
        !human.settled &&
        random.number({ max: 100, integer: true }) < nearby.length
      )
        human.settled = true;
      if (!human.settled) {
        if (nearby.length) {
          const shuffled = random.sample(nearby, {
            sampleCount: nearby.length,
            algorithm: "fisher-yates-descending",
          });
          shuffled.sort((a, b) => human.distanceTo(a) - human.distanceTo(b));
          human.rotate({ towards: shuffled[0]! });
        }
        move(human, settings.humanSpeed);
      }
      const mammothsHere = grid.agentsAt(grid.fieldAt(human)!, {
        source: population("mammoth"),
      });
      if (mammothsHere.length) {
        const r = random.number({ max: 100, integer: true });
        if (r < 3) {
          human.delete();
          continue;
        }
        if (r < 3 + settings.oddsOfKilling) {
          random.sample(mammothsHere)[0]!.delete();
          humanKilledMammothCount++;
        }
      }
      reproduce(human, 12 * 12, settings.humanBirthRate);
    }
  }
  function dieNaturally() {
    for (const group of ["human", "mammoth"] as const) {
      const members = population(group);
      for (const resident of random.sample(members, {
        sampleCount: members.length,
        algorithm: "fisher-yates-descending",
      })) {
        if (
          resident.age > (group === "human" ? 50 : 30) * 12 &&
          random.number() * 100 < 5
        ) {
          resident.delete();
          continue;
        }
        if (
          density(resident) > (group === "human" ? 0.75 : 0.5) &&
          random.number() * 100 < 5
        ) {
          resident.delete();
          continue;
        }
        if (
          group === "mammoth" &&
          grid.fieldAt(resident)!.terrain === "changed" &&
          random.number() * 100 < 5
        ) {
          climateKilledMammothCount++;
          resident.delete();
          continue;
        }
        if (random.number() * 100 < 0.33) resident.delete();
      }
    }
  }
  function advance(stepCount = 1) {
    validateStepCount(stepCount);
    for (let i = 0; i < stepCount; i++) {
      climateChange();
      mammothsAct();
      humansAct();
      dieNaturally();
      for (const resident of population()) resident.age++;
      world.tick.advance();
      record();
    }
  }
  function read() {
    const agents = population().map((a) => ({
      id: a.id,
      x: a.x,
      y: a.y,
      originalX: a.x + 48,
      originalY: a.y + 48,
      heading: a.heading,
      age: a.age,
      settled: a.settled,
      group: a.group,
    }));
    return {

      tick: world.tick.value,
      width: 97,
      height: 97,
      years: world.tick.value / 12,
      parameters: settings,
      humanKilledMammothCount: humanKilledMammothCount,
      climateKilledMammothCount: climateKilledMammothCount,
      mammoths: agents.filter((a) => a.group === "mammoth"),
      humans: agents.filter((a) => a.group === "human"),
      cells: grid.fields.map((field) => ({
        id: field.id,
        x: field.x,
        y: field.y,
        originalX: field.x + 48,
        originalY: field.y + 48,
        terrain: field.terrain,
      })),
      history: history.map((p) => ({ ...p })),
      randomState: random.state,
    };
  }
  setup();
  return {
    setup,
    advance,
    read,
    hasLandAhead,
    move,
    reproduce,
    density,
    climateChange,
    mammothsAct,
    humansAct,
    dieNaturally,
    setParameters(
      update: Partial<
        Omit<Parameters, "seed" | "mammothCount" | "humanCount">
      >,
    ) {
      settings = parseParameters(inputs, { ...settings, ...update });
    },
  };
}
export const model = { title: "Mammoth Extinction", description: "Mammoth herds face human hunters and a changing climate.", inputs, create } satisfies Definition<
  Parameters,
  ReturnType<typeof create>
>;
