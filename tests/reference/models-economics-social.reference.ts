import { describe, expect, test } from "bun:test";
import { create as bar } from "../../models/el-farol/model.ts";
import { Random } from "city-library";
import { create as fruit } from "../../models/fruit-wars/model.ts";
import { create as book } from "../../models/limited-order-book/model.ts";
import { create as bidding } from "../../models/bidding-market/model.ts";
import { create as stores } from "../../models/hotellings-law/model.ts";
import { create as rebellion } from "../../models/rebellion/model.ts";
import { create as ethnicity } from "../../models/ethnocentrism/model.ts";
import { create as rumor } from "../../models/rumor-mill/model.ts";
import { create as signaling } from "../../models/signaling-game/model.ts";
import { create as development } from "../../models/piaget-vygotsky-game/model.ts";

describe("selected economics source-specific banks and games", () => {
  test("El Farol canonical occupancy, attendance history, immutable strategies and deterministic independent instances", () => {
    const a = bar({ seed: 12 }),
      b = bar({ seed: 12 });
    const strategy = a.read().people[0]!.strategies;
    expect(a.read().people.every((p) => !p.attend)).toBe(true);
    expect(a.read().attendance).toBe(a.read().history[0]!);
    a.advance(20);
    expect(b.read().tick).toBe(0);
    b.advance(20);
    const current = a.read();
    expect(current.people[0]!.strategies).toEqual(strategy);
    expect(current.attendance).toBe(
      current.people.filter((p) => p.attend).length,
    );
    expect(current.history[0]).toBe(current.attendance);
    expect(new Set(current.people.map((p) => `${p.x},${p.y}`)).size).toBe(100);
    expect(current.history).toEqual(b.read().history);
    expect(a.read().randomState).toEqual(current.randomState);
  });
});

describe("selected market and foraging source mechanisms", () => {

  test("Fruit world wraps and observations do not draw or expose mutable genomes", () => {
    const f = fruit({ seed: 7 });
    f.advance(100);
    const first = f.read();
    expect(f.read().randomState).toEqual(first.randomState);
    expect(
      first.foragers.every(
        (a) => a.x >= -32.5 && a.x < 32.5 && a.y >= -32.5 && a.y < 32.5,
      ),
    ).toBe(true);
    expect(Object.isFrozen(first.foragers[0]!.genome)).toBe(true);
    expect(first.bushes.every((b) => b.x % 3 === 0 && b.y % 3 === 0)).toBe(
      true,
    );
  });

  test("Orderbook utility is deliberately pre-match and source no-trade failure does not tick", () => {
    const b = book();
    const before = b.read();
    b.advance();
    expect(b.read().traders.map((t) => t.utility)).toEqual(
      before.traders.map((t) => t.utility),
    );
    expect(
      b
        .read()
        .traders.some((t) => t.cash + t.belief * t.stockpile !== t.utility),
    ).toBe(true);
    const isolated = book({ honestTraderCount: 1, cunningTraderCount: 0 });
    expect(() => isolated.advance()).toThrow("division by zero");
    expect(isolated.read().tick).toBe(0);
    expect(() => isolated.submitOrder(0, true, 0, 1)).toThrow();
  });

  test("Bidding odd starting-money uses the native ceil integer bound", () => {
    const market = bidding({ startingMoney: 25, seed: 1 });
    const random = Random.create({ seed: 1 });
    // Source setup: 50 even-distribution sellers consume supply and ask draws.
    for (let i = 0; i < 100; i++) random.number();
    random.number(); // First buyer demand precedes its money draw.
    const expected = 12.5 + random.number({ max: 13, integer: true });
    expect(market.read().buyers[0]!.money).toBe(expected);
    expect(
      market
        .read()
        .buyers.every((buyer) => buyer.money >= 12.5 && buyer.money <= 24.5),
    ).toBe(true);
  });

  test("Hotelling consumers partition shares and pricing-only leaves all coordinates fixed", () => {
    const h = stores({ rules: "pricing-only" });
    const initial = h.read();
    h.advance(3);
    const after = h.read();
    expect(after.consumers.length).toBe(1681);
    expect(after.stores.reduce((n, s) => n + s.areaCount, 0)).toBe(1681);
    expect(after.stores.map((s) => [s.x, s.y])).toEqual(
      initial.stores.map((s) => [s.x, s.y]),
    );
    const randomBefore = after.randomState;
    h.read();
    expect(h.read().randomState).toEqual(randomBefore);
    h.setRules({ rules: "moving-only" });
    const prices = h.read().stores.map((s) => s.price);
    h.advance();
    expect(h.read().stores.map((s) => s.price)).toEqual(prices);
  });
});

test("Rebellion mixed turns preserve population and legal torus cells", () => {
  const m = rebellion({
    initialAgentDensity: 5,
    initialCopDensity: 1,
    governmentLegitimacy: 0,
    vision: 2,
    maxJailTerm: 1,
  });
  m.advance(20);
  const s = m.read();
  expect(s.agentCount).toBe(80);
  expect(s.copCount).toBe(16);
  expect(s.quietCount + s.activeCount + s.jailedCount).toBe(80);
  expect(s.jailedCount).toBe(0); // random1 is always0, then end-of-tick decay
  for (const a of s.agents) {
    expect(Number.isInteger(a.x) && Number.isInteger(a.y)).toBe(true);
    expect(a.x >= 0 && a.x <= 39 && a.y >= 0 && a.y <= 39).toBe(true);
  }
});

test("ethnocentrism death includes new immigrants and newborns", () => {
  const m = ethnicity({
    immigrantCountPerDay: 100,
    initialPtr: 1,
    deathRate: 1,
    mutationRate: 1,
  });
  m.advance(3);
  expect(m.read().agents.length).toBe(0);
  expect(m.read().tick).toBe(3);
});
test('rumor interventions are atomic and no-source setup is not a terminal state',()=>{
 const m=rumor({setup:'random',initClique:0});m.advance(3);expect(m.read().tick).toBe(3);expect(m.read().clique).toBe(0);expect(m.read().stopped).toBe(false);
 const before=m.read();expect(()=>m.hearAt({x:50.5,y:0})).toThrow();expect(()=>m.setColorMode('bad' as never)).toThrow();expect(m.read()).toEqual(before);m.seedOne();expect(m.read().clique).toBe(1);expect(m.read().cells.find(c=>c.x===0&&c.y===0)!.firstHeard).toBe(4);
});
test('all four development strategies preserve source legal distances and score barriers',()=>{
 for(const strategy of ['random','piagetian','vygotskiian','piaget-vygotsky'] as const){const m=development({playerCount:10,strategy,randomizeStrategyEachRun:false,attemptCountPerRun:5});m.advance(20);const s=m.read();expect(s.tick).toBe(20);expect(s.results[strategy]).toHaveLength(4);expect(s.players.every(p=>p.score===Math.abs(p.x)&&p.maxMoveCount>=0&&p.maxMoveCount<=120)).toBe(true);expect(s.players.every(p=>p.x>=-60&&p.x<=60&&p.y>=-25&&p.y<=25)).toBe(true);}
});
test('signaling natural learned threshold stops before another round or random draw',()=>{
 const m=signaling({printProbabilities:false});m.advance(100000);const before=m.read();expect(before.probabilityOfSuccess).toBeGreaterThan(0.99);expect(before.stopped).toBe(true);expect(before.tick).toBe(4373);m.advance(100);expect(m.read()).toEqual(before);m.advance(0);expect(m.read()).toEqual(before);
});
