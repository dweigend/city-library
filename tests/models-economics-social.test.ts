import { describe, expect, test } from "bun:test";
import { create as cashFlow } from "../models/cash-flow/model.ts";
import { create as reserves } from "../models/bank-reserves/model.ts";
import { create as basic, sentence } from "../models/prisoners-dilemma-basic/model.ts";
import { create as iterated, payoff, strategyAction } from "../models/prisoners-dilemma-two-person-iterated/model.ts";
import { bestStrategy, predictAttendance } from "../models/el-farol/model.ts";
import { Random } from "city-library";
import { create as fruit, genomeTraits } from "../models/fruit-wars/model.ts";
import { create as book, floorToUnit } from "../models/limited-order-book/model.ts";
import { create as bidding, changePrice } from "../models/bidding-market/model.ts";
import { create as stores } from "../models/hotellings-law/model.ts";
import { create as traffic } from "../models/braess-paradox/model.ts";
import { create as choice } from "../models/consumer-choice/model.ts";
import { create as rebellion } from "../models/rebellion/model.ts";
import { create as language } from "../models/language-change/model.ts";
import { create as party } from "../models/party/model.ts";
import { create as ethnicity } from "../models/ethnocentrism/model.ts";
import { create as minority } from "../models/minority-game/model.ts";
import { create as rumor } from "../models/rumor-mill/model.ts";
import { create as signaling } from "../models/signaling-game/model.ts";
import { create as development } from "../models/piaget-vygotsky-game/model.ts";
import { create as heroes } from "../models/heroes-and-cowards/model.ts";

describe("selected economics source-specific banks and games", () => {
  test("Cash Flow preserves signed negative-availability loans, rather than silently clamping", () => {
    const model = cashFlow({ personCount: 0, reserves: 0 });
    model.setAccounts([
      { x: 0, y: 0, wallet: -5, savings: 0, loans: 20 },
      { x: 1, y: 1, wallet: 0, savings: 10, loans: 0 },
    ]);
    model.bankBalanceSheet();
    expect(model.read().bankToLoan).toBe(-10);
    const id = model.read().people[0]!.id;
    const identity = model.read().moneyTotal - model.read().loansTotal;
    model.balanceBooks(id);
    const after = model.read();
    expect(after.people[0]!.wallet).toBe(-15);
    expect(after.people[0]!.loans).toBe(10);
    expect(after.bankToLoan).toBe(0);
    expect(after.moneyTotal - after.loansTotal).toBe(identity);
  });
  test("partial repayment withdraws then repays the wallet, and report reads do not mutate state", () => {
    const model = cashFlow({ personCount: 0 });
    model.setAccounts([{ x: 0, y: 0, wallet: 0, savings: 3, loans: 5 }]);
    model.balanceBooks(model.read().people[0]!.id);
    expect(model.read().people[0]).toMatchObject({
      wallet: 0,
      savings: 0,
      loans: 2,
    });
    const a = model.read();
    expect(model.read()).toEqual(a);
    expect(Object.isFrozen(a.people[0])).toBe(true);
  });
  test("Bank Reserves phases and sticky colors retain source distinctions", () => {
    const model = reserves({ personCount: 0 });
    model.setAccounts([{ x: 0, y: 0, wallet: 0, savings: 11, loans: 0 }]);
    const id = model.read().people[0]!.id;
    model.updateAppearance(id);
    expect(model.read().people[0]!.color).toBe("#38a339");
    model.withdrawFromSavings(id, 11);
    model.updateAppearance(id);
    expect(model.read().people[0]!.color).toBe("#38a339");
    expect(model.read().people[0]!.wealth).toBe(0);
    model.advance(2);
    expect(model.read().bankDeposits).toBe(0);
    model.advance();
    expect(model.read().bankDeposits).toBe(11);
  });
  test("Cash Flow starts with 0/10 wallets, Bank Reserves with 1..10 and empty initial class counters", () => {
    const cash = cashFlow(),
      bank = reserves();
    expect(cash.read().people.length).toBe(473);
    expect(
      cash.read().people.every((p) => p.wallet === 0 || p.wallet === 10),
    ).toBe(true);
    expect(cash.read().middleClassPersonCount).toBe(473);
    expect(bank.read().people.length).toBe(57);
    expect(
      bank.read().people.every((p) => p.wallet >= 1 && p.wallet <= 10),
    ).toBe(true);
    expect(bank.read().middleClassPersonCount).toBe(0);
    bank.advance();
    expect(bank.read().middleClassPersonCount).toBe(57);
    expect(bank.read().wealthHistogram.every((p) => p.y === 0)).toBe(true);
  });
  test("one-shot outcome action always reinitializes choices and uses no native clock", () => {
    expect(sentence(true, true).years).toBe(1);
    expect(sentence(false, true).years).toBe(0);
    expect(sentence(true, false).years).toBe(5);
    expect(sentence(false, false).years).toBe(3);
    const model = basic({ partnerSilenceKnown: true, partnerSilent: true });
    model.answer();
    expect(model.read().years).toBe(1);
    model.setRules({ partnerSilent: false });
    model.answer();
    expect(model.read().years).toBe(5);
    expect(model.read().nativeTick).toBeNull();
    expect(model.read().roundCount).toBe(2);
  });
  test("iterated payoffs and strategy memories preserve delayed retaliation", () => {
    expect([
      payoff(false, false),
      payoff(true, false),
      payoff(false, true),
      payoff(true, true),
    ]).toEqual([3, 5, 0, 1]);
    const random = Random.create();
    expect(
      strategyAction(
        "tit-for-two-tats",
        { defectNow: false, partnerDefected: true, partnerDefectedPast: false },
        random,
      ),
    ).toBe(false);
    expect(
      strategyAction(
        "unforgiving",
        { defectNow: true, partnerDefected: false, partnerDefectedPast: false },
        random,
      ),
    ).toBe(true);
    const model = iterated({
      humanStrategy: "defect",
      computerStrategy: "tit-for-two-tats",
    });
    model.advance(2);
    expect(model.read().human.score).toBe(13);
    expect(model.read().computer.score).toBe(3);
    model.advance();
    expect(model.read().human.score).toBe(14);
    expect(model.read().computer.score).toBe(4);
    expect(model.read().computer.averageScore).toBe(1);
  });
  test("El Farol uses unclamped linear predictions and bounded last-tie-wins retrospective selection", () => {
    expect(predictAttendance([-1, -1], [100])).toBe(-200);
    expect(
      bestStrategy(
        [
          [0.5, 0],
          [0, 1],
        ],
        [50, 50],
        1,
      ).selected,
    ).toBe(1);
    const high = bestStrategy(
      [
        [100, 0],
        [200, 0],
      ],
      [100, 100],
      1,
      1,
    );
    expect(high.selected).toBe(1);
    expect(high.prediction).toBe(20000);
    expect(() => predictAttendance([1], [1])).toThrow(RangeError);
  });
});

describe("selected market and foraging source mechanisms", () => {
  test("Fruit traits derive from all four genome partitions and extinction stops before another tick", () => {
    const genome = Array<number>(240).fill(0);
    genome.fill(1, 0, 20);
    genome.fill(1, 60, 95);
    genome.fill(1, 120, 127);
    genome.fill(1, 180, 191);
    expect(genomeTraits(genome)).toEqual({
      intelligence: 20,
      speed: 15,
      strength: 25,
      reactiveAggression: 7,
      proactiveAggression: 11,
    });
    expect(() => genomeTraits([0, 1])).toThrow();
    const f = fruit({
      initialForagerCount: 1,
      initialFruitBushCount: 0,
      bushGrowthChance: 0,
      maxAge: 1,
    });
    f.advance(50);
    expect(f.read().tick).toBe(2);
    expect(f.read().ageDeathCount).toBe(1);
    expect(f.read().deathCount).toBe(0); // declared native global is never incremented
    expect(f.read().strength).toBeNull(); // explicit empty-plot adaptation
  });

  test("Orderbook equal quotes never cross; strict quotes trade at the lower ask and conserve assets", () => {
    const equal = book({ honestTraderCount: 2, cunningTraderCount: 0 });
    equal.submitOrder(0, true, 10, 1);
    equal.submitOrder(1, false, 10, 1);
    equal.matchmakeAll();
    expect(equal.read().latestAmount).toBe(0);
    expect(equal.read().bids.length).toBe(1);
    expect(equal.read().asks.length).toBe(1);
    const crossed = book({ honestTraderCount: 2, cunningTraderCount: 0 });
    const before = crossed.read();
    crossed.submitOrder(0, true, 12, 1);
    crossed.submitOrder(1, false, 10, 1);
    crossed.matchmakeAll();
    const after = crossed.read();
    expect(after.latestAmount).toBe(1);
    expect(after.latestPrice).toBe(10);
    expect(after.traders[0]!.cash).toBe(before.traders[0]!.cash - 10);
    expect(after.traders[1]!.cash).toBe(before.traders[1]!.cash + 10);
    expect(after.traders[0]!.stockpile).toBe(before.traders[0]!.stockpile + 1);
    expect(after.traders[1]!.stockpile).toBe(before.traders[1]!.stockpile - 1);
    expect(after.tick).toBe(0); // source matching procedure itself does not tick
    expect(floorToUnit(0.2999, 0.01)).toBe(0.29);
  });

  test("Bidding first pairing changes quotes without selling; cent rounding cannot freeze a quote", () => {
    const m = bidding();
    const first = m.read();
    m.advance();
    const second = m.read();
    expect(second.saleCount).toBe(0);
    expect(second.remainingSupplyItemCount).toBe(
      first.sellers.reduce((n, s) => n + s.saleItemCount, 0),
    );
    expect(second.sellers[0]!.askingPrice).toBe(
      changePrice(first.sellers[0]!.askingPrice, -2),
    );
    expect(second.buyers[0]!.willingToPay).toBe(
      changePrice(first.buyers[0]!.willingToPay, 2.5),
    );
    expect(changePrice(0.01, 2.5)).toBe(0.02);
    expect(changePrice(0.01, -2)).toBe(0.01);
    const emptyWallets = bidding({ startingMoney: 0 });
    emptyWallets.advance(20);
    expect(emptyWallets.read().tick).toBe(0);
    expect(emptyWallets.read().done).toBe(true);
  });

  test("Hotelling allocates every consumer and pricing-only keeps stores in place", () => {
    const market = stores({ storeCount: 2, rules: "pricing-only" });
    const positions = market.read().stores.map(({ x, y }) => [x, y]);
    market.advance();
    const { consumers, stores: shops } = market.read();
    expect(shops.map(({ x, y }) => [x, y])).toEqual(positions);
    expect(shops.reduce((sum, shop) => sum + shop.areaCount, 0)).toBe(consumers.length);
    expect(consumers).toHaveLength(1681);
  });

  test("Braess closing middle road waits for its existing commuters, then prevents further middle routes", () => {
    const b = traffic({ mode: "empirical-analytical" });
    b.advance(100);
    expect(b.read().commuters.some((a) => a.route === 2)).toBe(true);
    b.setRules({ middleOn: false });
    b.advance();
    expect(b.read().middlePrev).toBe(true);
    b.advance(1800);
    expect(b.read().middlePrev).toBe(false);
    expect(b.read().commuters.some((a) => a.route === 2)).toBe(false);
  });
});

test("consumer utilities combine retained experience and current neighbors only after consumption", () => {
  const m = choice({
    consumerCount: 10,
    meanConnectionCount: 2,
    initialOrangePercent: 100,
    qualityOrange: 1,
    qualityBlue: 0,
    normInfluence: 1,
    informationExchange: 0,
    exploration: 0,
  });
  expect(m.read().edges.length).toBe(10);
  m.advance();
  expect(
    m
      .read()
      .consumers.every(
        (a) => a.choice === 0 && a.utilities[0] === 1 && a.utilities[1] === 0,
      ),
  ).toBe(true);
  const previous = m.read();
  m.setParameters({ qualityOrange: 0 });
  expect(m.read().consumers).toEqual(previous.consumers);
  m.advance();
  expect(
    m.read().consumers.every((a) => a.choice === 0 && a.satisfaction[0] === 0),
  ).toBe(true);
  expect(m.read().cluster).toBe(1);
  expect(() => choice({ consumerCount: 2, meanConnectionCount: 5 })).toThrow();
  const empty = choice({ consumerCount: 0 });
  empty.advance();
  expect(empty.read().cluster).toBeNull();
  expect(empty.read().tick).toBe(1);
});

test("Rebellion setup keeps free occupancy distinct; zero legitimacy and no police follows grievance", () => {
  const m = rebellion({
    initialCopDensity: 0,
    initialAgentDensity: 10,
    movement: false,
    governmentLegitimacy: 0,
    vision: 0,
  });
  expect(new Set(m.read().agents.map((a) => `${a.x},${a.y}`)).size).toBe(160);
  m.advance();
  for (const a of m.read().agents) expect(a.active).toBe(a.hardship > 0.1);
  m.setParameters({ governmentLegitimacy: 1 });
  m.advance();
  expect(m.read().quietCount).toBe(160);
  m.watchOne();
  const s = m.read();
  expect(s.parameters.visualization).toBe("3d");
  expect(s.agents.find((a) => a.id === s.watchedId)!.hardship).toBe(
    Math.max(...s.agents.map((a) => a.hardship)),
  );
  expect(() =>
    rebellion({ initialCopDensity: 50, initialAgentDensity: 51 }),
  ).toThrow();
});

test("language redistribution truncates n-of fractions and retains topology; reset retains spoken output", () => {
  const m = language({
    nodeCount: 3,
    percentGrammar1: 50,
    updateAlgorithm: "threshold",
    thresholdVal: 0,
    sinkState1: false,
  });
  const edges = m.read().edges;
  expect(m.read().grammar1SpeakerCount).toBe(1);
  m.advance();
  expect(m.read().grammar1SpeakerCount).toBe(3);
  m.resetNodes();
  expect(m.read().grammar1SpeakerCount).toBe(1);
  expect(m.read().edges).toEqual(edges);
  const spoken = m.read().nodes.map((a) => a.spokenState);
  m.advance();
  m.resetNodes();
  expect(m.read().nodes.map((a) => a.spokenState)).toEqual(spoken);
  m.setParameters({
    percentGrammar1: 100,
    updateAlgorithm: "reward",
    logistic: false,
  });
  m.redistributeGrammars();
  m.advance(20);
  expect(m.read().meanState).toBe(1);
});

test("party stale happiness stops before a changed tolerance is applied; groups are atomic", () => {
  const m = party({ personCount: 0, groupCount: 5, tolerance: 99 });
  m.setGroups([["male", "female"], [], [], [], []]);
  expect(m.read().happyCount).toBe(2);
  m.setParameters({ tolerance: 0 });
  m.advance();
  expect(m.read().tick).toBe(0);
  expect(m.read().stopped).toBe(true);
  m.setGroups([["male", "female"], [], [], [], []]);
  expect(m.read().happyCount).toBe(0);
  m.advance();
  expect(m.read().people.every((a) => a.group !== 0 && !a.happy)).toBe(true);
  const snap = m.read();
  expect(() =>
    m.setGroups([["male"], [], [], [], ["bad" as "male"]]),
  ).toThrow();
  expect(m.read()).toEqual(snap);
  expect(() =>
    m.setGroups([
      Object.defineProperty([], "0", {
        get() {
          throw new Error("must not read");
        },
      }),
      [],
      [],
      [],
      [],
    ]),
  ).toThrow();
  expect(m.read()).toEqual(snap);
});

test("ethnocentrism full cooperation is directed and PTR remains unclamped", () => {
  const m = ethnicity({
    setup: "full",
    immigrantCountPerDay: 0,
    deathRate: 0,
    mutationRate: 0,
    initialPtr: 0,
    costOfGiving: 0,
    gainOfReceiving: 1,
    immigrantChanceCooperateWithSame: 1,
    immigrantChanceCooperateWithDifferent: 1,
  });
  m.advance();
  let s = m.read();
  expect(s.turn.meet).toBe(10404);
  expect(s.turn.coopOwn + s.turn.coopOther).toBe(10404);
  expect(s.agents.length).toBe(2601);
  expect(s.agents.every((a) => a.ptr === 4)).toBe(true);
  expect(s.turnRatios.coopPercent).toBe(1);
  expect(s.genotypeMean.cc).toBe(2601);
  m.setParameters({ deathRate: 1 });
  m.advance();
  s = m.read();
  expect(s.agents.length).toBe(0);
  expect(s.cumulative.meet).toBe(20808);
  m.setupEmpty();
  expect(m.read().turnRatios.coopPercent).toBe(0);
  expect(m.read().genotypeMean.cc).toBe(0);
});

test('minority rewards old actual and virtual choices before shifting history',()=>{
 const m=minority({playerCount:11,memory:2,strategiesPerAgent:3});const before=m.read();m.advance();const after=m.read();
 expect(after.history).toBe((2*before.history+before.minority)%4);
 for(const a of after.agents){const b=before.agents.find(b=>b.id===a.id)!;expect(a.score).toBe(Number(b.choice===before.minority));expect(a.strategyScores).toEqual(b.strategies.map(s=>Number(s[before.history]===before.minority)));expect(a.strategyScores[a.currentStrategy]).toBe(Math.max(...a.strategyScores));expect(a.choice).toBe(a.strategies[a.currentStrategy]![after.history]!);}
 expect(after.zeroCount).toBe(after.agents.filter(a=>a.choice===0).length);expect(after.minority).toBe(after.zeroCount<=5?0:1);
 expect(after.successHistogram.counts.reduce((a,b)=>a+b,0)).toBe(11);
});
test('minority source one-agent zero-mean movement failure retains scored tick',()=>{
 const m=minority({playerCount:1,memory:1,strategiesPerAgent:1});m.advance(8);expect(m.read().tick).toBe(1);expect(m.read().avgScore).toBe(0);expect(m.read().diagnostic).toContain('divides by zero');expect(m.read().agents[0]!.score).toBe(0);
 expect(()=>minority({memory:1,strategiesPerAgent:5})).toThrow();expect(()=>minority({playerCount:2})).toThrow();
});
test('rumor transmits only from pre-tick clique and counts repeated exposures',()=>{
 const m=rumor();expect(m.read().clique).toBe(1);m.advance();expect(m.read().clique).toBe(2);expect(m.read().totalHeard).toBe(2);
 m.hearAt({x:50,y:50});m.hearAt({x:50,y:50});expect(m.read().cells.find(c=>c.x===50&&c.y===50)!.timesHeard).toBe(2);
 const old=m.read();m.advance();expect(m.read().totalHeard).toBe(old.totalHeard+old.clique);expect(m.read().ratio).toBe(m.read().clique/m.read().previousClique);
});
test('rumor toroidal corner has four face neighbors',()=>{
 const m=rumor({setup:'random',initClique:0});m.hearAt({x:50,y:50});m.advance();const heard=m.read().cells.filter(c=>c.timesHeard>0&&!(c.x===50&&c.y===50));expect(heard).toHaveLength(1);const c=heard[0]!;expect([[49,50],[-50,50],[50,49],[50,-50]]).toContainEqual([c.x,c.y]);
});
test('signaling initializes both rectangular urn systems and reinforces matched choices only',()=>{
 const m=signaling({stateCount:3,signalCount:2,printProbabilities:false});expect(m.read().probabilityOfSuccess).toBeCloseTo(1/3,14);
 for(let i=0;i<300;i++){const before=m.read();m.advance();const after=m.read();const round=after.lastRound!;expect(after.timesCorrect-before.timesCorrect).toBe(Number(round.correct));
  for(let s=0;s<3;s++)for(let g=0;g<2;g++){expect(after.senderUrns[s]![g]!-before.senderUrns[s]![g]!).toBe(Number(round.correct&&round.state===s&&round.signal===g));expect(after.receiverUrns[g]![s]!-before.receiverUrns[g]![s]!).toBe(Number(round.correct&&round.state===s&&round.signal===g));}}
 expect(m.read().timesWrong+m.read().timesCorrect).toBe(m.read().tick);
});
test('signaling prints detached output without a random draw or clock advance',()=>{
 const m=signaling();const before=m.read();expect(m.printProbabilities()).toContain('Sender probabilities:');expect(m.read().randomState).toEqual(before.randomState);expect(m.read().tick).toBe(0);expect(m.read().successRate).toBeNull();
});
test('development Piagetian zero-error memory and per-run stop preserve midpoint record',()=>{
 const m=development({playerCount:10,strategy:'piagetian',randomizeStrategyEachRun:false,moveError:0,attemptCountPerRun:2,stopAfterEachRun:true});m.advance();const first=m.read();expect(first.results.piagetian).toEqual([first.meanScore]);expect(first.players.every(p=>p.score===p.bestScore&&p.maxMoveCount===p.bestMaxMoveCount)).toBe(true);m.advance(20);expect(m.read().tick).toBe(2);expect(m.read().stopped).toBe(true);expect(m.read().players.map(p=>p.score)).toEqual(first.players.map(p=>p.score));m.advance();expect(m.read().attemptCount).toBe(1);expect(m.read().tick).toBe(3);
});
test('heroes source-specific midpoint and extrapolation work with asynchronous target positions',()=>{
 const m=heroes({personCount:3});const rows=[{x:0,y:0,personality:'cowardly' as const,friend:1,enemy:2},{x:1,y:0,personality:'brave' as const,friend:2,enemy:2},{x:5,y:0,personality:'brave' as const,friend:0,enemy:1}];m.setActors(rows);m.advance();expect(m.read().agents[0]!.x).toBeCloseTo(-0.1,14);m.setActors(rows.map((a,i)=>i===0?{...a,personality:'brave' as const}:a));m.advance();expect(m.read().agents[0]!.x).toBeCloseTo(0.1,14);
});
test('heroes rejects the upper half-open edge and atomic malformed references',()=>{
 const m=heroes({personCount:3});const before=m.read();const rows=[{x:0,y:0,personality:'brave' as const,friend:1,enemy:2},{x:1,y:0,personality:'brave' as const,friend:0,enemy:2},{x:2,y:0,personality:'brave' as const,friend:0,enemy:1}];expect(()=>m.setActors([{...rows[0]!,x:16.5},rows[1]!,rows[2]!])).toThrow();expect(()=>m.setActors([{...rows[0]!,friend:0},rows[1]!,rows[2]!])).toThrow();expect(m.read()).toEqual(before);
 const random=before.randomState;m.setActors(rows);expect(m.read().randomState).toEqual(random);m.preset(1086013561);expect(m.read().parameters.personalities).toBe('mixed');expect(m.read().agents).toHaveLength(68);expect(m.read().tick).toBe(0);
});
test('rumor all-informed stop is a preflight without time or randomness',()=>{
 const m=rumor();for(let y=-50;y<=50;y++)for(let x=-50;x<=50;x++)m.hearAt({x,y});const before=m.read();m.advance(100);const after=m.read();expect(after.clique).toBe(10201);expect(after.tick).toBe(0);expect(after.stopped).toBe(true);expect(after.randomState).toEqual(before.randomState);expect(after.totalHeard).toBe(before.totalHeard);m.advance(0);expect(m.read()).toEqual(after);
});

test('heroes blocked short forward retains position while the phase and tick continue',()=>{
 const m=heroes({personCount:3});
 m.setActors([
  {x:16.49,y:0,personality:'cowardly',friend:1,enemy:2},
  {x:16.4,y:0,personality:'brave',friend:2,enemy:2},
  {x:-16,y:0,personality:'brave',friend:1,enemy:1},
 ]);
 m.advance();const after=m.read();expect(after.agents[0]!.x).toBe(16.49);expect(after.agents[0]!.y).toBe(0);
 expect(after.agents[1]!.x).toBeCloseTo(16.3,12);expect(after.agents[2]!.x).toBeCloseTo(-15.9,12);
 expect(after.tick).toBe(1);expect(after.diagnostic).toBeNull();
 const natural=heroes();natural.advance(100);expect(natural.read().tick).toBe(100);expect(natural.read().diagnostic).toBeNull();
});
