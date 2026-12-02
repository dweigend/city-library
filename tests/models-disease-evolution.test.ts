import { describe, expect, test } from "bun:test";
import { create as disease } from "../models/disease-solo/model.ts";
import { create as hiv } from "../models/hiv/model.ts";
import { create as virus } from "../models/virus/model.ts";
import { create as repressilator } from "../models/repressilator-1d/model.ts";
import { create as bacterium } from "../models/crispr-bacterium/model.ts";
import { create as ecosystem } from "../models/crispr-ecosystem/model.ts";
import { create as epidemic } from "../models/epidem-basic/model.ts";
import { create as travel } from "../models/epidem-travel-and-control/model.ts";
import { create as geneSwitch } from "../models/genevo-1-genetic-switch/model.ts";
import { create as synthesis, complementaryMRNABase, mrnaStringFromDNAString, whichProteinForThisCodon } from "../models/dna-protein-synthesis/model.ts";
import { create as anisogamy, gameteDiameter, tickAdvanceAmount } from "../models/anisogamy/model.ts";
import { create as peppered } from "../models/peppered-moths/model.ts";
import { create as baldwin, fitnessOf } from "../models/baldwin-effect/model.ts";
import { create as mammoths } from "../models/mammoths/model.ts";
import terrain from "../models/mammoths/data/terrain.json";
import { create as sexRatio, adultSexRatio } from "../models/sex-ratio-equilibrium/model.ts";
import { create as infection } from "../models/bacterial-infection/model.ts";
import { create as vision, visionRadius, energyCost, weightedDistance } from "../models/vision-evolution/model.ts";
import { create as drift } from "../models/gendrift-t-interact/model.ts";
import { create as mendel } from "../models/mendelian-inheritance/model.ts";

describe("native contact and molecular compositions", () => {
  test("Disease Solo caches sickness only in GO and keeps distinct run histories", () => {
    const model = disease({ seed: 11, androidCount: 20, infectionChance: 0 });
    model.infect();
    expect(model.read().sickCount).toBe(0);
    expect(model.read().agents.filter((agent) => agent.infected)).toHaveLength(
      1,
    );
    model.advance(8);
    expect(model.read().sickCount).toBe(1);
    expect(model.read().tick).toBe(8);
    model.setupKeep();
    expect(model.read().runNumber).toBe(2);
    expect(
      model.read().history.some((point) => point.run === 1 && point.tick === 8),
    ).toBe(true);
    model.setupClear();
    expect(model.read().runNumber).toBe(1);
    expect(model.read().history).toHaveLength(1);
  });

  test("Disease user movement takes native unit substeps at the hard edge", () => {
    const model = disease({ androidCount: 1, stepSize: 5 });
    model.move(90);
    model.move(90);
    model.move(90);
    const user = model.read().agents.find((agent) => agent.group === "user")!;
    expect(user.x).toBeCloseTo(10);
    expect(user.y).toBeCloseTo(0);
    expect(model.read().tick).toBe(0);
    model.move(270);
    expect(
      model.read().agents.find((agent) => agent.group === "user")!.x,
    ).toBeCloseTo(5);
  });

  test("HIV has ceiling-style source initial infections and no coupling at zero tendency", () => {
    const model = hiv({
      seed: 21,
      initialPersonCount: 81,
      averageCouplingTendency: 0,
      averageTestFrequency: 0,
    });
    expect(model.read().agents.filter((agent) => agent.infected)).toHaveLength(
      3,
    );
    model.advance(12);
    expect(
      model
        .read()
        .agents.every((agent) => !agent.coupled && agent.partnerId === null),
    ).toBe(true);
    expect(model.read().agents.filter((agent) => agent.infected)).toHaveLength(
      3,
    );
    model.setParameters({ averageCouplingTendency: 5 });
    expect(
      model.read().agents.every((agent) => agent.couplingTendency === 0),
    ).toBe(true);
    model.advance();
    expect(
      model.read().agents.every((agent) => agent.couplingTendency > 0),
    ).toBe(true);
  });

  test("Virus source recovery threshold is strict and deaths precede spreading", () => {
    const model = virus({
      seed: 12,
      personCount: 40,
      infectiousness: 0,
      duration: 1,
      chanceRecover: 0,
    });
    model.advance();
    expect(model.read().agents.filter((agent) => agent.sick)).toHaveLength(10);
    model.advance();
    expect(model.read().agents.filter((agent) => agent.sick)).toHaveLength(0);
    expect(model.read().tick).toBe(2);
    const tick = model.read().tick;
    model.advance(5);
    expect(model.read().tick).toBe(tick + 5);
  });

  test("Virus immunity and mortality remain separate from presentation shape", () => {
    const model = virus({
      seed: 3,
      personCount: 40,
      infectiousness: 0,
      chanceRecover: 99,
      duration: 0,
    });
    model.advance();
    expect(
      model.read().agents.filter((agent) => agent.remainingImmunity === 52)
        .length,
    ).toBeGreaterThan(0);
    const healthy = model.read().agents.filter((agent) => !agent.sick).length;
    model.setParameters({ agentShape: "circle" });
    expect(model.read().agents.every((agent) => agent.shape === "circle")).toBe(
      true,
    );
    expect(model.read().agents.filter((agent) => !agent.sick)).toHaveLength(
      healthy,
    );
  });

  test("Repressilator complete source phases remove initial TFs without translation", () => {
    const model = repressilator({
      seed: 31,
      initialTf0Count: 10,
      tfDecayProb: 1,
      tfsPerMRNA: 0,
    });
    expect(model.read().tfCounts).toEqual([10, 0, 0]);
    model.advance(6);
    expect(model.read().tfCounts).toEqual([0, 0, 0]);
    expect(model.read().signalOn).toBe(true);
    expect(model.read().genes.every((gene) => !gene.inhibited)).toBe(true);
    expect(model.getDNATFInhibits(2)).toBe(0);
    expect(model.getTFDNAIsInhibitedBy(0)).toBe(2);
  });

  test("Repressilator exposes source arithmetic failures instead of silently replacing synergy", () => {
    const model = repressilator({
      maxTFSynergy: 0,
      initialTf0Count: 0,
      initialTf1Count: 0,
      initialTf2Count: 0,
    });
    const tf = model.initializeTF(0, 0, 0);
    expect(model.tfCanBindGeneHere(tf)).toBe(true);
    expect(() => model.bindTFs()).toThrow("division by zero");
    expect(model.read().tick).toBe(0);
    expect(model.harmonicMean(0, 0)).toBe(0);
    expect(model.meanOnDuration()).toBe(0);
  });

  test("CRISPR zero function suppresses setup products and infection is an action without time", () => {
    const model = bacterium({
      seed: 41,
      initialArraySize: 3,
      maxVirusTypeCount: 1,
      crisprFunction: 0,
    });
    expect(model.read().array).toEqual([0, 0, 0]);
    expect(model.read().rnapCount).toBe(25);
    expect(model.read().cas9Count).toBe(0);
    expect(model.read().guideCount).toBe(0);
    model.infect(0);
    expect(model.read().virusCount).toBe(1);
    expect(model.read().tick).toBe(0);
    model.advance(3);
    expect(model.read().tick).toBe(3);
    expect(model.read().infected).toBe(false);
    expect(model.read().rnapCount).toBe(25);
  });

  test("CRISPR canonical molecular bonds keep the partners co-located", () => {
    const model = bacterium({ seed: 1 });
    model.advance();
    const state = model.read();
    expect(state.edges.length).toBeGreaterThan(0);
    for (const edge of state.edges) {
      const from = state.agents.find((agent) => agent.id === edge.from)!;
      const to = state.agents.find((agent) => agent.id === edge.to)!;
      expect(from.bound).toBe(true);
      expect(to.bound).toBe(true);
      expect(from.x).toBeCloseTo(to.x, 12);
      expect(from.y).toBeCloseTo(to.y, 12);
      expect([from.group, to.group].sort()).toEqual(["cas9", "guide"]);
    }
  });

  test("CRISPR common infection preserves empty-prefix and duplicate-sublist source errors", () => {
    const emptyPrefix = bacterium({ processivity: 0, crisprFunction: 0 });
    expect(() => emptyPrefix.commonInfection()).toThrow("empty prefix");
    const duplicates = bacterium({
      maxVirusTypeCount: 1,
      initialArraySize: 15,
      crisprFunction: 0,
      processivity: 100,
    });
    expect(() => duplicates.commonInfection()).toThrow("sublist");
  });
});

describe("source mechanisms and exact public boundaries", () => {
  test("epiDEM Basic excludes same patch, uses neighbor patches, and recovers the infected snapshot only", () => {
    const model = epidemic({
      seed: 3,
      initialPersonCount: 50,
      infectionChance: 100,
      averageRecoveryTime: 1,
      recoveryChance: 100,
    });
    const [source, sameField, adjacent] = model.world.agents as unknown as {
      infected: boolean;
      cured: boolean;
      susceptible: boolean;
      infectionLength: number;
      recoveryTime: number;
      move(options: { to: { x: number; y: number } }): void;
    }[];
    for (const person of model.world.agents as unknown as {
      infected: boolean;
      cured: boolean;
    }[]) {
      person.infected = false;
      person.cured = true;
    }
    source!.infected = true;
    source!.cured = false;
    source!.move({ to: { x: 0, y: 0 } });
    sameField!.cured = false;
    sameField!.move({ to: { x: 0, y: 0 } });
    adjacent!.cured = false;
    adjacent!.move({ to: { x: 1, y: 0 } });
    model.infect(model.world.agents[0] as Parameters<typeof model.infect>[0]);
    expect(sameField!.infected).toBe(false);
    expect(adjacent!.infected).toBe(true);
    source!.infectionLength = 1;
    source!.recoveryTime = 1;
    model.maybeRecover(
      model.world.agents[0] as Parameters<typeof model.maybeRecover>[0],
    );
    expect(source!.cured).toBe(true);
    expect(source!.infected).toBe(false);
  });

  test("epiDEM controlled recovery ends before future ticks", () => {
    const model = epidemic({
      seed: 22,
      initialPersonCount: 200,
      infectionChance: 0,
      recoveryChance: 100,
      averageRecoveryTime: 1,
    });
    const count = model.read().infectedCount;
    expect(count).toBeGreaterThan(0);
    model.advance(20);
    expect(model.read().infectedCount).toBe(0);
    expect(model.read().curedCount).toBe(count);
    expect(model.read().tick).toBeLessThanOrEqual(4);
    const stoppedAt = model.read().tick;
    model.advance();
    expect(model.read().tick).toBe(stoppedAt);
  });

  test("travel source all-inoculated logarithm error retains phase state and zero tick", () => {
    const model = travel({
      seed: 51,
      initialPersonCount: 100,
      initialAmbulanceCount: 2,
      infectionChance: 0,
      recoveryChance: 100,
      averageRecoveryTime: 1,
      inoculationChance: 100,
    });
    expect(model.read().agents.filter((p) => p.ambulance)).toHaveLength(2);
    expect(model.read().agents.filter((p) => p.susceptible)).toHaveLength(0);
    expect(() => model.advance()).toThrow("Source R0 logarithm");
    expect(model.read().tick).toBe(0);
    expect(model.read().agents).toHaveLength(102);
  });

  test("CRISPR extinction stops without food or clock mutations; active food stays bounded", () => {
    const stopped = ecosystem({ initialBacteriumCount: 10, initialVirusCount: 0 });
    const food = stopped.read().cells.map((f) => f.foodEnergy);
    stopped.advance(10);
    expect(stopped.read().tick).toBe(0);
    expect(stopped.read().stopped).toBe(true);
    expect(stopped.read().cells.map((f) => f.foodEnergy)).toEqual(food);
    const active = ecosystem({
      seed: 43,
      initialBacteriumCount: 20,
      initialVirusCount: 20,
      infectionChance: 0,
    });
    active.advance(4);
    expect(active.read().tick).toBe(4);
    expect(
      active
        .read()
        .cells.every((f) => f.foodEnergy >= 0 && f.foodEnergy <= 100),
    ).toBe(true);
  });

  test("CRISPR replication kills canonical host and creates nineteen children plus parent", () => {
    const model = ecosystem({ seed: 9, initialBacteriumCount: 1, initialVirusCount: 1 });
    const host = model.world.agents.find(
      (p) => "group" in p && p.group === "bacterium",
    ) as Parameters<typeof model.replicate>[1];
    const virus = model.world.agents.find(
      (p) => "group" in p && p.group === "virus",
    ) as Parameters<typeof model.replicate>[0];
    model.replicate(virus, host);
    expect(host.alive).toBe(false);
    expect(model.read().bacteriaCount).toBe(0);
    expect(model.read().virusCount).toBe(20);
    expect(
      model
        .read()
        .agents.filter((p) => p.group === "virus")
        .every((p) => p.x === virus.x && p.y === virus.y),
    ).toBe(true);
  });

  test("GenEvo energy accounting, synthesis cost and division follow explicit source thresholds", () => {
    const model = geneSwitch({
      seed: 32,
      rnapCount: 0,
      lacICount: 1,
      lactose: false,
      glucose: false,
    });
    model.advance(10);
    expect(model.read().energy).toBeCloseTo(999.9, 9);
    model.setParameters({ glucose: true });
    model.advance();
    expect(model.read().energy).toBeCloseTo(1009.89, 9);
    model.synthesizeProteins();
    expect(model.read().energy).toBeCloseTo(909.89, 9);
    expect(model.read().lacYCount).toBe(5);
    expect(model.read().lacZCount).toBe(5);
    model.divideCell();
    expect(model.read().energy).toBeCloseTo(454.945, 9);
    expect(model.read().divisionCount).toBe(1);
  });

  test("DNA source complement, overlapping starts and stop exclusion remain explicit", () => {
    expect(mrnaStringFromDNAString("ATGC")).toBe("UACG");
    expect(complementaryMRNABase("U")).toBe("A");
    expect(complementaryMRNABase("x")).toBe("");
    expect(whichProteinForThisCodon("AUG")).toBe("Met");
    expect(() => whichProteinForThisCodon("ATG")).toThrow(RangeError);
    const short = synthesis({ initialDNAString: "one-short-gene" });
    expect(short.read().originalGenes.map((p) => p.code)).toEqual(["ATGTGG"]);
    const nested = synthesis({ initialDNAString: "two-nested-genes" });
    expect(nested.read().originalGenes).toHaveLength(2);
  });

  test("DNA event gates, complete translation and unique protein retention across replication", () => {
    const model = synthesis({ seed: 52, initialDNAString: "one-short-gene" });
    model.translate("original");
    model.releaseProtein("original");
    model.advance();
    expect(model.read().proteins).toHaveLength(0);
    model.transcribe("original");
    model.advance();
    model.releaseMRNA("original");
    model.advance(40);
    expect(model.read().mrnas.every((p) => p.released)).toBe(true);
    model.translate("original");
    model.advance();
    model.releaseProtein("original");
    model.advance();
    expect(model.read().proteins.map((p) => p.value)).toEqual(["-Met-Trp"]);
    model.setParameters({ mutationType: "insertion", nucleotidesAffected: 1 });
    model.replicateDNA();
    expect(model.read().duplicateDNAString).toHaveLength(13);
    expect(model.read().proteins).toHaveLength(1);
    const before = model.read();
    model.read().originalGenes.splice(0);
    model.read().agents.splice(0);
    expect(model.read()).toEqual(before);
  });
});

describe("first five source mechanisms", () => {

  test("Anisogamy diameter/partial delta, inherited strategies and capacity", () => {
    expect(gameteDiameter(Math.PI)).toBe(2);
    expect(tickAdvanceAmount([])).toBe(1);
    expect(tickAdvanceAmount([gameteDiameter(0.5) / 10])).toBeCloseTo(0.1, 14);
    const model = anisogamy({
      seed: 21,
      maxAdultCount: 10,
      mutationSigma: 0,
      speedSizeCorrelation: true,
    });
    expect(model.read().adults.every((a) => a.gameteSizeTrait === 0.25)).toBe(
      true,
    );
    model.advance();
    expect(model.read().tick).toBe(1);
    model.advance(30);
    const state = model.read();
    expect(state.adults.length).toBeLessThanOrEqual(10);
    expect(
      [...state.adults, ...state.gametes, ...state.zygotes].every(
        (a) => a.gameteSizeTrait === 0.25,
      ),
    ).toBe(true);
    expect(state.tick).toBeGreaterThan(1);
    expect(model.read()).toEqual(state);
  });

  test("Peppered pollution actions are non-ticking and non-random; empty go still ticks", () => {
    const model = peppered({ mothCount: 0, speed: 100 });
    const rng = model.read().randomState;
    for (let i = 0; i < 8; i++) model.polluteWorld();
    expect(model.read().darkness).toBe(8);
    expect(model.read().darkening).toBe(true);
    model.polluteWorld();
    expect(model.read().darkening).toBe(false);
    expect(model.read().randomState).toEqual(rng);
    expect(model.read().tick).toBe(0);
    model.advance(2);
    expect(model.read().tick).toBe(2);
    expect(model.read().moths).toEqual([]);
  });

  test("Baldwin threshold equality, zero-weight reproduction and source fractional counts", () => {
    expect(fitnessOf([1, 0], [1, 1], 0.5)).toBe(0.5);
    expect(fitnessOf([1, 0], [1, 1], 0.49)).toBe(0);
    const model = baldwin({
      seed: 1,
      populationSize: 20,
      smoothness: 0,
      geneLength: 100,
    });
    expect(model.read().randomLearners.every((a) => a.fitness === 0)).toBe(
      true,
    );
    model.advance();
    expect(model.read().randomLearners).toHaveLength(20);
    const fractional = baldwin({ seed: 1, populationSize: 12 });
    fractional.advance();
    expect(fractional.read().nonLearners).toHaveLength(11); // ceil2.4 removal, floor2.4 births
    expect(fractional.read().smartLearners).toHaveLength(11);
    expect(() => baldwin({ populationSize: 1 }).advance()).not.toThrow(); // repeat0 performs no tournament
  });

  test("Mammoths literal terrain matches every original-derived field; climate precedes movement", () => {
    const model = mammoths({
      seed: 1,
      mammothCount: 10,
      humanCount: 0,
      climateChangeDecayChance: 100,
      mammothBirthRate: 0,
    });
    const before = model.read();
    expect(before.cells).toHaveLength(97 * 97);
    expect(before.cells.filter((c) => c.terrain === "land")).toHaveLength(2505);
    for (const cell of before.cells) {
      expect(cell.terrain === "land").toBe(
        terrain.rows[cell.originalY]![cell.originalX] === "1",
      );
    }
    expect(
      before.mammoths.every((a) =>
        before.cells.some(
          (c) =>
            c.originalX === a.originalX &&
            c.originalY === a.originalY &&
            c.terrain === "land",
        ),
      ),
    ).toBe(true);
    model.advance();
    expect(model.read().cells.every((c) => c.terrain !== "land")).toBe(true);
    expect(model.read().humanKilledMammothCount).toBe(0);
    expect(before.cells.filter((c) => c.terrain === "land")).toHaveLength(2505);
    const empty = mammoths({ mammothCount: 0, humanCount: 0 });
    empty.advance();
    expect(empty.read().tick).toBe(1);
  });
});

{
  test("sex-ratio preserves native all-males numerator, death threshold and empty reporter contract", () => {
    expect(
      adultSexRatio([
        { sex: "male", adult: false },
        { sex: "female", adult: true },
      ]),
    ).toBe(100);
    const m = sexRatio({ initialPopulationSize: 0 });
    expect(() => m.matingSuccess("male")).toThrow("nonempty");
    const a = m.makeIndividual("male");
    a.age = 10;
    a.longevity = 10;
    m.checkIfDead(a);
    expect(a.alive).toBe(true);
    expect(a.age).toBe(11);
    m.checkIfDead(a);
    expect(a.alive).toBe(false);
    expect(m.read().ageList).toEqual([11]);
    m.advance();
    expect(m.read().tick).toBe(0);
  });

  test("sex-ratio gestation equality births before increment and hatch inherits adult flag", () => {
    const m = sexRatio({
      seed: 11,
      initialPopulationSize: 0,
      gestationPeriod: 2,
      maximumLitterSize: 1,
    });
    const mother = m.makeIndividual("female");
    mother.carrying = true;
    mother.tempMaleChildChance = 1;
    mother.gestation = 1;
    m.reproduce(mother);
    expect(m.read().males.length).toBe(0);
    expect(mother.gestation).toBe(2);
    m.reproduce(mother);
    const s = m.read();
    expect(s.males.length).toBe(1);
    expect(s.males[0]!.adult).toBe(true);
    expect(s.males[0]!.age).toBe(0);
    expect(mother.carrying).toBe(false);
    expect(mother.childCount).toBe(1);
    expect(s.tick).toBe(0);
  });

  const noBacteria = {
    initialThreePoreBacteriumCountA: 0,
    initialFourPoreBacteriumCountA: 0,
    initialFivePoreBacteriumCountA: 0,
    initialSixPoreBacteriumCountA: 0,
    initialThreePoreBacteriumCountB: 0,
    initialFourPoreBacteriumCountB: 0,
    initialFivePoreBacteriumCountB: 0,
    initialSixPoreBacteriumCountB: 0,
    autoDoseA: "skip-all-doses" as const,
    autoDoseB: "skip-all-doses" as const,
  };

  test("infection reproduction preserves source parent reservations and movement-age reset", () => {
    const m = infection({ ...noBacteria, seed: 19 });
    const parent = m.makeBacteria(1, 3, "A")[0]!;
    expect(m.canReproduce(parent, 1)).toBe(true);
    m.reproduceBacteriaIntoAvailableSpace();
    const s = m.read();
    expect(s.bacteria.length).toBe(2);
    expect(s.cells.filter((c) => c.owner === parent.id).length).toBe(2);
    m.advance();
    expect(m.read().bacteria.some((a) => a.age === 1)).toBe(true);
    m.bacteriaDeath(parent);
    expect(m.read().cells.filter((c) => c.owner === parent.id).length).toBe(0);
  });

  test("infection extinction marks both regions, suppresses auto-dose and still advances time", () => {
    const m = infection({
      ...noBacteria,
      autoDoseA: "take-all-doses",
      autoDoseB: "take-all-doses",
    });
    m.advance(60);
    const s = m.read();
    expect(s.aWipedOut).toBe(true);
    expect(s.bWipedOut).toBe(true);
    expect(s.doseCountA).toBe(0);
    expect(s.minutes).toBe(60);
    expect(s.hours).toBe(1);
    expect(s.days).toBe(0);
  });

  test("vision source equations use shoreline land branch and PREY habitat in weighting", () => {
    expect(visionRadius(2, -1, 5)).toBe(3.4);
    expect(visionRadius(2, 0, 5)).toBe(7);
    expect(energyCost(1, 0, -1, 9)).toBe(0.5);
    expect(energyCost(1, 0, 0, 9)).toBe(9.5);
    expect(weightedDistance(2, -1, 1)).toBe(2 * Math.exp(1.5));
    expect(weightedDistance(2, 1, 1)).toBe(2 * Math.exp(-1.5));
  });

  test("vision death is strict negative and reproduction threshold is strict greater-than", () => {
    const m = vision({
      initialFishCount: 0,
      initialFoodCount: 0,
      reproductionRate: 100,
      mutationRate: 0,
    });
    const agent = m.makeFish({ x: 0, y: -1, energy: 0.5 });
    m.consumeEnergy(agent);
    m.death(agent);
    expect(agent.alive).toBe(true);
    agent.energy = 100;
    m.reproduce(agent);
    expect(m.read().fish.length).toBe(1);
    agent.energy = 200;
    m.reproduce(agent);
    expect(m.read().fish.length).toBe(2);
    expect(m.read().fish.map((a) => a.energy)).toEqual([100, 100]);
    agent.energy = -Number.EPSILON;
    m.death(agent);
    expect(agent.alive).toBe(false);
  });

  test("drift setup keeps all walls, removes turtles from them and does not recompute max-percent", () => {
    const m = drift({ agentCount: 30, colorCount: 2 });
    m.advance();
    const percentage = m.read().maxPercent;
    m.placeWall(0);
    const walls = m.read().cells.filter((c) => c.wall).length;
    expect(walls).toBe(105);
    m.setup();
    expect(m.read().maxPercent).toBe(percentage);
    expect(m.read().tick).toBe(0);
    expect(m.read().cells.filter((c) => c.wall).length).toBe(walls);
    expect(
      m.read().agents.every((a) => ![0, -17, 17].includes(Math.round(a.y))),
    ).toBe(true);
  });

  test("drift meet copies the right-hand patch color and single-color population stops before movement", () => {
    const m = drift({ agentCount: 1, colorCount: 2 });
    const source = m.makeAgent(15, 10, 10);
    const target = m.makeAgent(25, 11, 10);
    m.meet(source);
    expect(source.colorNumber).toBe(target.colorNumber);
    const single = drift({ agentCount: 1 });
    const s = single.read();
    single.advance(10);
    expect(single.read().tick).toBe(0);
    expect(single.read().agents).toEqual(s.agents);
  });

  test("Mendelian source crosses, persistent counters, genotype readback and prebatch cap", () => {
    const m = mendel({
      maleGenotype: "aa",
      femaleGenotype: "AA",
      offspringCount: 10,
    });
    m.makeF1Generation();
    expect(
      m
        .read()
        .mice.filter((a) => a.generation === "F1")
        .every((a) => a.genotype === "aA"),
    ).toBe(true);
    const offspring = m.read().mice.find((a) => a.generation === "F1")!;
    expect(m.displayGenotype(offspring.id)).toBe("aA");
    m.clearF1Generation();
    expect(m.read().darkOffspringCount).toBe(10);
    expect(m.read().mice.length).toBe(2);
    for (let n = 0; n < 5; n++) m.makeF1Generation();
    expect(m.read().mice.length).toBe(52);
    const before = m.read();
    m.makeF1Generation();
    expect(m.read().tick).toBe(before.tick);
    expect(m.read().trialNumber).toBe(before.trialNumber);
    expect(m.read().message).toContain("Too much population");
  });
}
