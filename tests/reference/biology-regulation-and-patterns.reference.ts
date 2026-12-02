import { describe, expect, test } from "bun:test";
import { create as createChloroplasts } from "../../models/chloroplasts-and-food/model.ts";

describe("biological regulation and pattern mechanisms", () => {

  test("Natural photosynthesis creates oxygen and glucose and preserves source counts", () => {
    const cell = createChloroplasts({ seed: 1 });
    cell.advance(1000);
    const state = cell.read();
    expect(state.oxygenCount).toBeGreaterThan(0);
    expect(state.producedGlucoseCount).toBeGreaterThan(0);
    expect(state.carbonDioxideCount).toBe(
      state.agents.filter((agent) => agent.group === "co2").length,
    );
    expect(state.atpSites.length).toBe(18);
    expect(
      state.carbonDioxideCount +
        state.agents.filter((agent) => agent.group === "carbon").length +
        state.producedGlucoseCount * 6,
    ).toBe(100);
    cell.setParameters({ autoStop: true, stopAt: 1000 });
    cell.advance(20);
    expect(cell.read().tick).toBe(1000);
    expect(cell.read().stopped).toBe(true);
  }, 20000);
});
