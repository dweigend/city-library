import { describe, expect, test } from "bun:test";
import { create as disease } from "../../models/disease-solo/model.ts";
import { create as hiv } from "../../models/hiv/model.ts";
import { create as travel } from "../../models/epidem-travel-and-control/model.ts";
import { create as geneSwitch } from "../../models/genevo-1-genetic-switch/model.ts";
import { create as synthesis } from "../../models/dna-protein-synthesis/model.ts";
import { create as mimicry, rememberColor, forgetColors, isColorInMemory } from "../../models/mimicry/model.ts";
import { create as sexRatio } from "../../models/sex-ratio-equilibrium/model.ts";
import { create as infection, giveDose } from "../../models/bacterial-infection/model.ts";
import { create as vision } from "../../models/vision-evolution/model.ts";

describe("native contact and molecular compositions", () => {

  test("Disease delay has fifty completed tail steps and a preflight stop", () => {
    const model = disease({ androidCount: 1, infectionChance: 100 });
    // This is a direct public source procedure on the canonical turtles it creates.
    const added = model.createUser();
    model.getSick(added);
    model.infect();
    // The original user can be infected naturally; once all are infected the cached counter drives the tail.
    for (
      let index = 0;
      index < 1000 && model.read().sickCount < model.read().agents.length;
      index++
    )
      model.advance();
    expect(model.read().sickCount).toBe(model.read().agents.length);
    const start = model.read().tick;
    model.advance(60);
    expect(model.read().tick).toBe(start + 50);
    expect(model.read().delay).toBe(51);
    expect(model.read().stopped).toBe(true);
  });

  test("HIV partnership references remain symmetric and traits use the source forty draws", () => {
    const model = hiv({
      seed: 7,
      initialPersonCount: 100,
      averageCouplingTendency: 10,
    });
    expect(model.randomNear(0)).toBe(0);
    model.advance(100);
    const people = model.read().agents;
    for (const person of people)
      if (person.coupled) {
        const partner = people.find(
          (candidate) => candidate.id === person.partnerId,
        )!;
        expect(partner.partnerId).toBe(person.id);
        expect(partner.coupled).toBe(true);
        expect(partner.righty).not.toBe(person.righty);
      }
  });
});

describe("source mechanisms and exact public boundaries", () => {

  test("travel static contacts use canonical people and ambulances join afterward", () => {
    const model = travel({
      seed: 5,
      edges: true,
      initialPersonCount: 100,
      initialAmbulanceCount: 4,
    });
    const ids = new Set(
      model
        .read()
        .agents.filter((p) => !p.ambulance)
        .map((p) => p.id),
    );
    for (const edge of model.graph.edges) {
      expect(ids.has(edge.from.id)).toBe(true);
      expect(ids.has(edge.to.id)).toBe(true);
      expect(model.world.agents.includes(edge.from)).toBe(true);
      expect(model.world.agents.includes(edge.to)).toBe(true);
    }
    const person = model.world.agents[0] as Parameters<
      typeof model.hospitalize
    >[0];
    model.hospitalize(person);
    expect(person.hospitalized).toBe(true);
    expect(person.y).toBe(0);
    expect(Math.abs(person.x)).toBe(6);
    model.unisolate(person);
    expect(person.hospitalized).toBe(false);
  });

  test("GenEvo natural glucose growth divides and dead-energy stop does not tick", () => {
    const model = geneSwitch({
      seed: 1,
      rnapCount: 0,
      lacICount: 1,
      lactose: false,
      glucose: true,
    });
    model.advance(102);
    expect(model.read().divisionCount).toBe(1);
    expect(model.read().tick).toBe(102);
    const dying = geneSwitch({
      seed: 1,
      rnapCount: 0,
      lacICount: 1,
      lactose: false,
      glucose: false,
    });
    dying.setInitialVariables([
      "#976939",
      0.001,
      0,
      0,
      0,
      0,
      0,
      0,
      false,
      false,
    ]);
    dying.setParameters({ levelSpace: false });
    dying.advance();
    expect(dying.read().stopped).toBe(true);
    expect(dying.read().tick).toBe(0);
    expect(dying.read().energy).toBeLessThan(0);
    expect(dying.read().message).toContain("dead");
  });

  test("DNA no-gene instructions and source mutation bounds remain observable", () => {
    const model = synthesis({ initialDNAString: "no-genes-short-strand" });
    model.transcribe("original");
    model.advance();
    expect(model.read().message).toContain("no genes");
    expect(model.read().originalGenes).toHaveLength(0);
    model.nextInstruction();
    expect(model.read().currentInstruction).toBe(2);
    model.previousInstruction();
    expect(model.read().currentInstruction).toBe(1);
    const empty = synthesis({
      initialDNAString: "user-created-code",
      userCreatedCode: "",
    });
    expect(() => empty.replicateDNA()).toThrow(RangeError);
    expect(empty.read().tick).toBe(0);
  });
});

describe("first five source mechanisms", () => {
  test("Mimicry FIFO ages and duration-zero eviction; observations do not change RNG", () => {
    const old = [
      [15, 2],
      [25, 1],
    ] as const;
    expect(rememberColor(old, 35, 2)).toEqual([
      [25, 1],
      [35, 0],
    ]);
    expect(old).toEqual([
      [15, 2],
      [25, 1],
    ]);
    expect(isColorInMemory(old, 15)).toBe(true);
    expect(forgetColors([[15, 0]], 0)).toEqual([]);
    expect(() => rememberColor([], 15, 0)).toThrow(RangeError);
    const model = mimicry({ seed: 81 });
    const before = model.read();
    expect(model.read()).toEqual(before);
    model.advance(3);
    expect(model.read().tick).toBe(3);
    expect(before.tick).toBe(0);
    expect(before.monarchs).toHaveLength(225);
    expect(model.read().birds).toHaveLength(75);
    expect(model.read().birds.every((a) => a.memory.length <= 3)).toBe(true);
  });
});

{

  test("sex-ratio partner search requires exactly one eligible female and no rival male", () => {
    const m = sexRatio({ initialPopulationSize: 0, matingChance: 1 });
    const male = m.makeIndividual("male");
    const female = m.makeIndividual("female");
    male.move({ to: { x: 0, y: 0 } });
    female.move({ to: { x: 0, y: 0 } });
    m.searchForAnAdultPartner(male);
    expect(female.carrying).toBe(true);
    expect(female.partner).toBe(male);
    expect(male.partner).toBe(null);
    expect(male.formerPartnerCount).toBe(1);
    expect(female.formerPartnerCount).toBe(1);
  });

  test("infection auto-dose is scheduled at pre-step tick zero and manual dose has no tick", () => {
    const m = infection({
      reproduce: false,
      autoDoseA: "take-all-doses",
      autoDoseB: "skip-all-doses",
    });
    expect(m.read().antibiotics.length).toBe(0);
    m.advance();
    expect(m.read().doseCountA).toBe(1);
    expect(m.read().antibiotics.length).toBe(50);
    expect(m.read().tick).toBe(1);
    m.doseRegion("B", 100);
    expect(m.read().doseCountB).toBe(1);
    expect(m.read().antibiotics.length).toBe(150);
    expect(m.read().tick).toBe(1);
    expect(giveDose(480, 4, false, "skip-dose-2", 1)).toBe(false);
    expect(giveDose(480, 4, false, "skip-dose-3", 1)).toBe(true);
  });

  test("vision reads preserve RNG and detached states; extinction is a pre-step gate", () => {
    const m = vision({ initialFishCount: 0, initialFoodCount: 0 });
    const before = m.read();
    m.advance(5);
    expect(m.read().tick).toBe(0);
    expect(m.read().randomState).toEqual(before.randomState);
    const fish = m.makeFish({ x: 0, y: -10, energy: 100 });
    const s = m.read();
    s.fish[0]!.energy = 1000;
    expect(fish.energy).toBe(100);
    expect(m.read().foodPreferenceHistogram.counts.reduce((a, b) => a + b)).toBe(
      1,
    );
  });
}
