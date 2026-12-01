import { test } from "bun:test";
import assert from "node:assert/strict";
import { Agent, Random, World, type RandomState } from "city-library";

test("uniform integers floor the offset before adding large safe integer bounds", () => {
  const min = Number.MAX_SAFE_INTEGER - 10;
  const random = Random.create();
  const reference = Random.create();
  for (let i = 0; i < 30; i++) {
    assert.equal(random.number({ min, max: Number.MAX_SAFE_INTEGER, integer: true }), min + Math.floor(reference.number() * 10));
  }
});

test("state is deeply frozen detached continuation with atomic closed-schema validation", () => {
  const random = Random.create({ seed: 42 });
  random.number();
  const saved = random.state;
  assert.notEqual(saved, random.state);
  assert.ok(Object.isFrozen(saved) && Object.isFrozen(saved.continuation));
  for (const bad of [
    { ...saved, extra: true },
    { algorithm: "mulberry32", seed: 1 },
    { ...saved, seed: 0x100000000 },
    { ...saved, algorithm: "unsupported-interleaved-activation" },
    { ...saved, continuation: { ...saved.continuation, revision: "other" } },
    { ...saved, continuation: { ...saved.continuation, word: -1 } },
    { ...saved, continuation: { ...saved.continuation, gaussian: Infinity } },
    { ...saved, continuation: { ...saved.continuation, extra: 1 } },
  ]) {
    assert.throws(() => { random.state = bad as RandomState; });
    assert.deepEqual(random.state, saved);
  }
  random.state = { ...saved, seed: -1, continuation: { ...saved.continuation, gaussian: -0 } };
  assert.equal(random.seed, 0xffffffff);
  assert.ok(Object.is(random.state.continuation.gaussian, -0));
  assert.ok(Object.is(random.copy().state.continuation.gaussian, -0));
  random.reseed(1);
  assert.equal(random.state.continuation.gaussian, null);
});

test("sampling preflight preserves stream on invalid weights and source errors", () => {
  const random = Random.create();
  const before = random.state;
  let calls = 0;
  assert.deepEqual(random.sample([1, 2, 3], { sampleCount: 0, weight(value) { calls++; return value; } }), []);
  assert.equal(calls, 3);
  function* broken() { yield 1; throw new Error("source failed"); }
  assert.throws(() => random.sample(broken()));
  assert.throws(() => random.sample([1, 2], { weight: () => Number.MAX_VALUE }));
  assert.throws(() => random.sample([1, 2], { weight: () => -1 }));
  assert.throws(() => random.sample([1], { sampleCount: 0, weight: () => NaN }));
  assert.throws(() => random.sample([1], { weight() { throw new Error("weight failed"); } }));
  assert.throws(() => random.sample(42 as never));
  assert.throws(() => random.sample([1], { sampleCount: Number.MAX_SAFE_INTEGER + 1 }));
  assert.deepEqual(random.state, before);
});

test("sampling preserves duplicate positions and tiny positive weights", () => {
  const person = Agent.create();
  assert.deepEqual(Random.create().sample([person, person], { sampleCount: 4 }), [person, person]);
  const source = [{ weight: Number.MAX_VALUE }, { weight: Number.MIN_VALUE }];
  assert.deepEqual(Random.create().sample(source, { sampleCount: 2, weight: (entry) => entry.weight }), source);
  const tiny = Random.create().sample(["a", "b"], { sampleCount: 2, weight: () => Number.MIN_VALUE });
  assert.equal(tiny.length, 2);
  assert.equal(new Set(tiny).size, 2);
});

test("sampling acquires and invokes a source iterator exactly once", () => {
  let reads = 0;
  let calls = 0;
  const source = Object.defineProperty({}, Symbol.iterator, {
    get() {
      reads++;
      if (reads > 1) return undefined;
      return function* () { calls++; yield "a"; yield "b"; };
    },
  }) as Iterable<string>;
  const chosen = Random.create().sample(source, { sampleCount: 2, order: "source" });
  assert.deepEqual(chosen, ["a", "b"]);
  assert.equal(reads, 1);
  assert.equal(calls, 1);
  assert.throws(() => Random.create().sample({ 0: "a", length: 1 } as never));
});

test("source ordering with replacement remains the same draw schedule", () => {
  const first = Random.create();
  const second = Random.create();
  const source = ["a", "b", "c"];
  const draw = first.sample(source, { replace: true, sampleCount: 10 });
  const ordered = second.sample(source, { replace: true, sampleCount: 10, order: "source" });
  assert.deepEqual(ordered, [...draw].sort());
  assert.deepEqual(first.state, second.state);
  assert.deepEqual(source, ["a", "b", "c"]);
});

test("nested local state/reseed operations preserve outermost checkpoint and predecessor", () => {
  const random = Random.create();
  random.number();
  const main = random.state;
  random.local(() => {
    random.reseed(42);
    random.number();
    const temporary = random.state;
    const copy = random.copy();
    assert.deepEqual(copy.state, temporary);
    assert.equal(random.local(() => random.number()), 0.002735721180215478);
    assert.deepEqual(random.state, temporary);
    random.state = { ...temporary, seed: 9, continuation: { ...temporary.continuation, word: 100 } };
    assert.equal(random.local(() => random.number()), 0.002735721180215478);
  });
  assert.deepEqual(random.state, main);
});

test("continuation writes preserve Random identity retained by World", () => {
  const random = Random.create();
  const world = World.create({ random });
  const saved = random.state;
  const expected = random.number();
  random.state = saved;
  assert.equal(world.random, random);
  assert.equal(world.random.number(), expected);
  assert.equal(world.tick.value, 0);
  assert.throws(() => { (random as unknown as { algorithm: string }).algorithm = "other"; });
  assert.throws(() => { (random as unknown as { seed: number }).seed = 3; });
});

{
  const firstDraw = 0.6270739405881613;
  const secondDraw = 0.002735721180215478;

  function unchanged(random: ReturnType<typeof Random.create>, action: () => unknown) {
    const before = random.state;
    assert.throws(action);
    assert.deepEqual(random.state, before);
  }

  test("uniform options are closed data and invalid domains leave continuation unchanged", () => {
    const random = Random.create();
    for (const options of [
      null, [], 1, { extra: 1 }, { min: "0" }, { max: Infinity }, { min: NaN },
      { min: 2, max: 2 }, { min: 3, max: 2 }, { integer: "true" }, { integer: 1 },
      { min: 0.5, max: 3, integer: true },
      { min: -Number.MAX_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER, integer: true },
      { distribution: "exponential", mean: -1 }, { distribution: "gamma", shape: 0, rate: 1 },
      { distribution: "uniform", mean: 1 }, { bound: 2 },
    ]) unchanged(random, () => random.number(options as never));
    let reads = 0;
    const accessor = Object.defineProperty({}, "min", { get() { reads += 1; return 0; } });
    unchanged(random, () => random.number(accessor));
    assert.equal(reads, 0);
    unchanged(random, () => random.number({ [Symbol("option")]: 1 } as never));
    assert.equal(random.number(), firstDraw);
  });

  test("uniform adjacent representable intervals remain max-exclusive with exactly one draw", () => {
    for (const [min, max] of [[1, 1 + Number.EPSILON], [-1 - Number.EPSILON, -1]] as const) {
      const random = Random.create();
      const result = random.number({ min, max });
      assert.equal(result, min);
      assert.ok(result >= min && result < max);
      assert.equal(random.number(), secondDraw);
    }
    const wide = Random.create();
    const finite = wide.number({ min: -Number.MAX_VALUE, max: Number.MAX_VALUE });
    assert.ok(Number.isFinite(finite));
    assert.ok(finite >= -Number.MAX_VALUE && finite < Number.MAX_VALUE);
    assert.equal(wide.number(), secondDraw);
    const singleInteger = Random.create();
    assert.equal(singleInteger.number({ min: 7, max: 8, integer: true }), 7);
    assert.equal(singleInteger.number(), secondDraw);
    unchanged(singleInteger, () => singleInteger.number({ integer: true, min: -Number.MAX_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER }));
  });

  test("state reads are detached frozen observations and replacement updates retained identity", () => {
    const random = Random.create({ seed: 42 });
    const world = World.create({ random });
    const before = random.state;
    const again = random.state;
    assert.notEqual(before, again);
    assert.notEqual(before.continuation, again.continuation);
    assert.ok(Object.isFrozen(before));
    assert.ok(Object.isFrozen(before.continuation));
    const supplied = {
      algorithm: "mulberry32" as const,
      seed: -1,
      continuation: {
        algorithm: "mulberry32" as const,
        revision: "agent-loom-random/1" as const,
        word: 1,
        gaussian: -0.5,
      },
    };
    random.state = supplied;
    assert.equal(world.random, random);
    assert.equal(random.seed, 0xffffffff);
    assert.equal(random.state.continuation.gaussian, -0.5);
    supplied.continuation.word = 99;
    supplied.continuation.gaussian = 7;
    assert.equal(random.state.continuation.word, 1);
    assert.equal(random.state.continuation.gaussian, -0.5);
    const copy = random.copy();
    assert.notEqual(copy, random);
    assert.deepEqual(copy.state, random.state);
    assert.equal(copy.number(), random.number());
    copy.reseed(3);
    assert.equal(copy.state.continuation.gaussian, null);
    assert.equal(random.seed, 0xffffffff);
    assert.deepEqual(before, again);
    const metadata = { seed: random.seed, algorithm: random.algorithm };
    try { Reflect.set(random, "seed", 123); } catch { /* Throwing is allowed. */ }
    try { Reflect.set(random, "algorithm", "unsupported-interleaved-activation"); } catch { /* Throwing is allowed. */ }
    assert.equal(random.seed, metadata.seed);
    assert.equal(random.algorithm, metadata.algorithm);
    assert.equal(world.tick.value, 0);
  });

  test("state closed-schema validation rejects atomically without evaluating getters", () => {
    const random = Random.create();
    const valid = random.state;
    const invalid: unknown[] = [
      null, [], {}, { ...valid, extra: 1 }, { ...valid, seed: 1.5 },
      { ...valid, seed: -0x80000001 }, { ...valid, seed: 0x100000000 },
      { ...valid, algorithm: "unsupported-interleaved-activation" },
      { ...valid, continuation: { ...valid.continuation, extra: 1 } },
      { ...valid, continuation: { ...valid.continuation, algorithm: "unsupported-interleaved-activation" } },
      { ...valid, continuation: { ...valid.continuation, revision: "unknown" } },
      { ...valid, continuation: { ...valid.continuation, word: -1 } },
      { ...valid, continuation: { ...valid.continuation, word: 0x100000000 } },
      { ...valid, continuation: { ...valid.continuation, word: 1.5 } },
      { ...valid, continuation: { ...valid.continuation, gaussian: Infinity } },
      { ...valid, continuation: { ...valid.continuation, gaussian: undefined } },
    ];
    let reads = 0;
    invalid.push(Object.defineProperty({ ...valid }, "seed", { get() { reads += 1; return 1; } }));
    invalid.push({ ...valid, continuation: Object.defineProperty({ ...valid.continuation }, "word", { get() { reads += 1; return 1; } }) });
    invalid.push({ ...valid, [Symbol("state")]: 1 });
    for (const value of invalid) unchanged(random, () => { random.state = value as typeof valid; });
    assert.equal(reads, 0);
    assert.equal(random.number(), firstDraw);
  });

  test("sample validates counts weights options and iterators before drawing", () => {
    const random = Random.create();
    for (const value of [null, undefined, 3, {}]) unchanged(random, () => random.sample(value as never));
    for (const options of [
      { count: -1 }, { count: 0.5 }, { count: NaN }, { count: Number.MAX_SAFE_INTEGER + 1 },
      { count: "2" }, { replace: 1 }, { order: "sorted" }, { compatibility: "unknown" },
      { weight: 2 }, { extra: 1 },
    ]) unchanged(random, () => random.sample([1, 2], options as never));
    for (const weight of [NaN, Infinity, -1, "1", null, Promise.resolve(1)]) {
      unchanged(random, () => random.sample([1, 2], { weight: () => weight as number }));
    }
    unchanged(random, () => random.sample([1, 2], { weight: () => Number.MAX_VALUE }));
    let reads = 0;
    unchanged(random, () => random.sample([1], Object.defineProperty({}, "count", { get() { reads += 1; return 1; } })));
    assert.equal(reads, 0);
    const failure = new Error("preflight failed");
    function* broken() { yield 1; throw failure; }
    assert.throws(() => random.sample(broken()), (error) => error === failure);
    assert.equal(random.number(), firstDraw);
    const before = random.state;
    let calls = 0;
    assert.throws(() => random.sample([1, 2, 3], { weight: () => { calls += 1; if (calls === 3) throw failure; return 1; } }), (error) => error === failure);
    assert.equal(calls, 3);
    assert.deepEqual(random.state, before);
  });

  test("zero count still preflights every weight exactly once but consumes no draw", () => {
    const random = Random.create();
    const calls: number[] = [];
    const before = random.state;
    assert.deepEqual(random.sample([1, 2, 3], { sampleCount: 0, weight: (value) => { calls.push(value); return value; } }), []);
    assert.deepEqual(calls, [1, 2, 3]);
    assert.deepEqual(random.state, before);
    unchanged(random, () => random.sample([1, 2], { sampleCount: 0, weight: () => NaN }));
    assert.deepEqual(random.sample([1, 2], { sampleCount: 3, replace: true, weight: () => 0 }), []);
    assert.deepEqual(random.state, before);
  });

  test("sampling treats repeated references as positions and source order is stable", () => {
    const shared = {};
    const other = {};
    const source = [shared, shared, other];
    const random = Random.create();
    const selected = random.sample(source, { sampleCount: 9 });
    assert.equal(selected.length, 3);
    assert.equal(selected.filter((value) => value === shared).length, 2);
    assert.equal(selected.filter((value) => value === other).length, 1);
    assert.deepEqual(source, [shared, shared, other]);
    const reference = Random.create();
    reference.number(); reference.number(); reference.number();
    assert.deepEqual(random.state, reference.state);
    assert.deepEqual(Random.create().sample(["a", "b", "c"], { sampleCount: 4, replace: true }), ["b", "a", "b", "c"]);
    assert.deepEqual(Random.create().sample(["a", "b", "c"], { sampleCount: 4, replace: true, order: "source" }), ["a", "b", "b", "c"]);
  });

  test("singleton selection and explicit full shuffle have distinct schedules", () => {
    const single = Random.create();
    assert.deepEqual(single.sample(["only"]), ["only"]);
    assert.equal(single.number(), secondDraw);
    const fullShuffleRandom = Random.create();
    assert.deepEqual(fullShuffleRandom.sample(["only"], { sampleCount: 1, algorithm: "fisher-yates-descending" }), ["only"]);
    assert.equal(fullShuffleRandom.number(), firstDraw);
    const empty = Random.create();
    assert.deepEqual(empty.sample([], { sampleCount: 0, algorithm: "fisher-yates-descending" }), []);
    assert.equal(empty.number(), firstDraw);
    for (const options of [
      { count: 2, algorithm: "fisher-yates-descending" },
      { count: 3, replace: true, algorithm: "fisher-yates-descending" },
      { count: 3, weight: () => 1, algorithm: "fisher-yates-descending" },
      { count: 3, order: "draw", algorithm: "fisher-yates-descending" },
    ]) {
      const random = Random.create();
      unchanged(random, () => random.sample([1, 2, 3], options as never));
    }
    const before = fullShuffleRandom.state;
    assert.throws(() => fullShuffleRandom.sample([1, 2], { sampleCount: 2, algorithm: "fisher-yates-descending", order: "draw" }));
    assert.throws(() => fullShuffleRandom.sample([1, 2], { sampleCount: 1, algorithm: "fisher-yates-descending" }));
    assert.deepEqual(fullShuffleRandom.state, before);
  });

  test("unsupported profiles distributions and raw branches do not draw", () => {
    const random = Random.create();
    for (const seed of [-0x80000001, 0x100000000, 1.5, NaN, Infinity]) unchanged(random, () => random.reseed(seed));
    unchanged(random, () => random.reseed("2" as never));
    for (const options of [{ kind: "int32" }, { kind: "int31", bound: 4 }, { kind: "gaussian" }, { kind: "double", bound: 2 }, {}, null]) {
      unchanged(random, () => random.raw(options as never));
    }
    assert.throws(() => Random.create({ algorithm: "unsupported-interleaved-activation" } as never));
    assert.throws(() => Random.create({ seed: "random" } as never));
    assert.equal(random.raw({ kind: "double" }), firstDraw);
  });

  test("nested local state and reseed restore predecessors without changing main checkpoint", () => {
    const random = Random.create({ seed: 1 });
    random.number();
    const main = random.state;
    const outcome = random.local(() => {
      random.reseed(9);
      random.number();
      const temporary = random.state;
      const copied = random.copy();
      assert.deepEqual(copied.state, temporary);
      assert.equal(copied.number(), random.number());
      const beforeNested = random.state;
      const nestedDraw = random.local(() => {
        assert.deepEqual(random.state, main);
        random.state = { ...main, seed: 4, continuation: { ...main.continuation, word: 4, gaussian: 0.25 } };
        assert.equal(random.seed, 4);
        return random.number();
      });
      assert.equal(typeof nestedDraw, "number");
      assert.deepEqual(random.state, beforeNested);
      return 7;
    });
    assert.equal(outcome, 7);
    assert.deepEqual(random.state, main);
    assert.equal(random.seed, 1);
  });

  test("local rejects asynchronous boundaries and always restores stream after observable effects", () => {
    const random = Random.create();
    const before = random.state;
    let effects = 0;
    assert.throws(() => random.local(async () => { effects += 100; }));
    assert.equal(effects, 0);
    const callable = Object.assign(() => {}, { then() {} });
    assert.throws(() => random.local(() => { effects += 1; random.number(); return callable; }));
    assert.deepEqual(random.state, before);
    const failure = new Error("then getter failed");
    const returned = Object.defineProperty({}, "then", { get() { throw failure; } });
    assert.throws(() => random.local(() => { effects += 1; random.number(); return returned; }), (error) => error === failure);
    assert.equal(effects, 2);
    assert.deepEqual(random.state, before);
    assert.equal(random.number(), firstDraw);
  });
}
