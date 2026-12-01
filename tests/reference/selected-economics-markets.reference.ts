import { describe, expect, test } from "bun:test";
import {
create as bidding
} from "../../models/bidding-market/model.ts";
import { create as traffic } from "../../models/braess-paradox/model.ts";

describe("selected market and foraging source mechanisms", () => {

  test("Bidding conserves goods and demand under random/concentrated mechanisms", () => {
    const m = bidding({
      supplyDistribution: "concentrated",
      demandDistribution: "concentrated",
      sellerBehavior: "mixed",
      buyerBehavior: "mixed",
      seed: 42,
    });
    const initial = m.read();
    m.advance(300);
    const after = m.read();
    expect(after.saleCount).toBe(
      after.sellers.reduce((n, s) => n + s.soldItemCount, 0),
    );
    expect(after.saleCount).toBe(
      after.buyers.reduce((n, b) => n + b.purchasedItemCount, 0),
    );
    expect(after.sellers.reduce((n, s) => n + s.saleItemCount + s.soldItemCount, 0)).toBe(
      initial.sellers.reduce((n, s) => n + s.saleItemCount, 0),
    );
    expect(after.buyers.reduce((n, b) => n + b.desiredItemCount + b.purchasedItemCount, 0)).toBe(
      initial.buyers.reduce((n, b) => n + b.desiredItemCount, 0),
    );
    expect(
      after.buyers.every((b) => b.desiredItemCount === 0 || b.willingToPay <= b.money),
    ).toBe(true);
  });

  test("Braess strict spawn timing, road-type semantics and all three policies execute", () => {
    for (const mode of [
      "probabilistic-greedy",
      "empirical-analytical",
      "best-known-with-random-deviation",
    ] as const) {
      const b = traffic({ mode });
      b.advance(26);
      expect(b.read().spawnedCarCount).toBe(0);
      b.advance();
      expect(b.read().spawnedCarCount).toBe(1);
      expect(b.read().commuters[0]!.ticksHere).toBe(2);
      expect(
        b.read().cells.find((p) => p.x === 0 && p.y === 22)?.roadType,
      ).toBe(1);
      expect(b.read().cells.find((p) => p.x === -22 && p.y === 0)?.delay).toBe(
        10,
      );
      b.advance(1500);
      const after = b.read();
      expect(after.completedCarCount).toBeGreaterThan(0);
      expect(after.spawnedCarCount).toBe(after.completedCarCount + after.commuters.length);
      expect(
        after.commuters.every(
          (a) => Number.isInteger(a.x) && Number.isInteger(a.y),
        ),
      ).toBe(true);
    }
  });
});
