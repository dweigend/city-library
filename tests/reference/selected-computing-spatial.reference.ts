import { describe, test, expect } from "bun:test";
import { create as swarm } from "../../models/particle-swarm-optimization/model.ts";
import {
create as robby
} from "../../models/robby-the-robot/model.ts";
describe("PSO actual landscape and update phases", () => {
  test("native201square,50particles,global best remains zero after setup", () => {
    const p = swarm();
    const s = p.read();
    expect(s.cells).toHaveLength(40401);
    expect(s.particles).toHaveLength(50);
    expect(s.globalBestValue).toBe(0);
    expect(s.landscape.filter((v) => v === 1)).toHaveLength(1);
    expect(Math.min(...s.landscape)).toBe(0);
    expect(s.parameters.particleInertia).toBe(0.98);
    expect(s.tick).toBe(0);
  });
});
describe("Robby full native fitness and intervention actions", () => {
  test("real20x100 evaluations, same seed replay, defaults and live next-population", () => {
    const r = robby({ populationSize: 20, seed: 13 }),
      b = robby({ populationSize: 20, seed: 13 });
    expect(r.read().population).toHaveLength(20);
    expect(
      r
        .read()
        .population.every(
          (p) => p.chromosome.length === 243 && Number.isFinite(p.fitness),
        ),
    ).toBe(true);
    r.advance();
    b.advance();
    expect(r.read().population).toEqual(b.read().population);
    expect(r.read().randomState).toEqual(b.read().randomState);
    expect(r.read().tick).toBe(1);
    const chosen = r.read();
    const best = chosen.population.find((p) => p.id === chosen.displayBestId)!;
    expect(best.displayDistance).toBe(0);
    expect(best.chromosome).toEqual(chosen.bestChromosome);
    r.setParameters({ populationSize: 22, mutationRate: 1 });
    r.advance();
    expect(r.read().population).toHaveLength(22);
    expect(r.read().tick).toBe(2);
  });
});
