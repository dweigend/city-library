import { expect, test } from "bun:test";
import {
  Agenda, Agent, EventTrace, Graph, Grid, Random, Signal, Store, World, run, stats, studies,
  type ActivationOptions, type ActivationSource, type PlannedRun, type StudyAxis, type StudyScenario,
} from "city-library";
import { centeredSpread } from "../library/stats/moments.ts";
import { activate } from "../library/world-composition/activation/index.ts";

function counter() {
  return { world: World.create(), count: 0, step() { this.count += 1; } };
}

test("CORE-01: before hooks cannot change the approved step and sample budgets", () => {
  const options = {
    parameters: [{}],
    seeds: [1],
    stepCount: 2,
    sampleIntervalSteps: 3,
    sampleInitial: false,
    sampleFinal: true,
    maxTotalStepCount: 2,
    maxTotalSampleCount: 1,
    create: counter,
    measure: (model: ReturnType<typeof counter>) => model.count,
    host: { advance(model: ReturnType<typeof counter>) { model.step(); } },
    before() {
      options.stepCount = 5;
      options.sampleIntervalSteps = 1;
      options.sampleInitial = true;
      options.host.advance = () => { throw new Error("Unvalidated host callback"); };
    },
  };
  const result = studies.run(options);
  expect(result.outcomes[0]).toMatchObject({
    status: "completed", completedStepCount: 2, samples: [{ step: 2, measurement: 2 }],
  });
});

test("Study step budgets cover every planned run before model creation", () => {
  let creations = 0;
  expect(() => studies.run({
    parameters: [{}],
    seeds: [1, 2],
    stepCount: 2,
    maxTotalStepCount: 3,
    create() {
      creations += 1;
      return counter();
    },
    measure: model => model.count,
  })).toThrow(RangeError);
  expect(creations).toBe(0);
});

test("CORE-02: unprintable errors and throwing dispose getters preserve outcomes", () => {
  let disposeReads = 0;
  const result = studies.run({
    parameters: [{}],
    seeds: [1, 2, 3],
    stepCount: 1,
    onError: "continue",
    create(_parameters, seed) {
      if (seed === 3) return counter();
      return {
        ...counter(),
        step() {
          if (seed === 1) throw Object.create(null);
        },
        get dispose(): () => void {
          disposeReads += 1;
          throw { toString() { throw new Error("Cannot format cleanup error"); } };
        },
      };
    },
    measure: model => model.count,
  });
  expect(disposeReads).toBe(2);
  expect(result.outcomes[0]).toMatchObject({
    status: "failed",
    error: { phase: "step", name: "Error", message: "Unprintable thrown value." },
    cleanupError: { phase: "dispose", name: "Error", message: "Unprintable thrown value." },
  });
  expect(result.outcomes[1]).toMatchObject({
    status: "failed", completedStepCount: 1, error: { phase: "dispose" },
  });
  expect(result.outcomes[2]?.status).toBe("completed");
});

test("CORE-03: Agenda.next and Agenda.advance deliver accepted references after deletion", () => {
  const agenda = Agenda.create<{ agent: Agent }>();
  const deleted = Agent.create();
  const live = Agent.create();
  const queued = { agent: deleted };
  agenda.add({ at: 1, data: queued });
  agenda.add({ at: 2, data: queued });
  agenda.add({ at: 3, data: { agent: live } });

  queued.agent = live;
  deleted.delete();
  expect(() => agenda.add({ at: 4, data: { agent: deleted } })).toThrow(TypeError);
  const event = agenda.next({ until: 4 });
  expect(event?.data.agent).toBe(deleted);
  expect(event?.data.agent.alive).toBe(false);
  expect(agenda.time).toBe(1);

  const events = agenda.advance({ until: 4 });
  expect(events.map(item => item.at)).toEqual([2, 3]);
  expect(events[0]?.data.agent).toBe(deleted);
  expect(events[1]?.data.agent).toBe(live);
  expect(agenda.time).toBe(4);
  expect(agenda.size).toBe(0);
});

test("CORE-03: EventTrace.read detaches data around canonical deleted and live agents", () => {
  const trace = EventTrace.create<{ agents: Agent[] }>({ capacity: 2 });
  const deleted = Agent.create();
  const live = Agent.create();
  trace.add({ at: 1, value: { agents: [deleted, live] } });
  deleted.delete();
  expect(() => trace.add({ at: 2, value: { agents: [deleted] } })).toThrow(TypeError);
  trace.add({ at: 2, value: { agents: [live] } });

  const first = trace.read();
  expect(first[0]?.value.agents[0]).toBe(deleted);
  expect(first[0]?.value.agents[1]).toBe(live);
  first[0]?.value.agents.pop();
  expect(trace.read()[0]?.value.agents[1]).toBe(live);
});

test("CORE-06: World run rejects both generator callback kinds before advancing time", () => {
  const world = World.create();
  world.tick.advance(4);
  function* generate() { yield 1; }
  async function* generateAsync() { yield 1; }
  const callbacks: (() => Iterator<number> | AsyncIterator<number>)[] = [generate, generateAsync];
  for (const step of callbacks) {
    expect(() => run(world, step, 2)).toThrow(TypeError);
    expect(world.tick.value).toBe(4);
  }
  run(world, () => {}, 1);
  expect(world.tick.value).toBe(5);
});

test("CORE-07: Agent.copy preserves the near-vertical frame and rotates independently", () => {
  for (const pitch of [89.9999999, -89.9999999]) {
    const original = Agent.create({}, {
      position: { x: 0, y: 0, z: 0 },
      orientation: { heading: 123, pitch, roll: 45 },
    });
    const copied = original.copy();
    copied.move(1e8);
    expect(original.x).toBe(0);
    original.move(1e8);
    expect([copied.x, copied.y, copied.z]).toEqual([original.x, original.y, original.z]);
    const independentlyRotated = copied.copy();
    independentlyRotated.rotate(30, { axis: "x" });
    copied.move(1);
    original.move(1);
    expect([copied.x, copied.y, copied.z]).toEqual([original.x, original.y, original.z]);
    expect(independentlyRotated.pitch).not.toBe(copied.pitch);
  }
});

test("CORE-08: study plans, scenarios, parameters, axes and axis values reject holes", () => {
  const options = { stepCount: 0, create: counter, measure: () => 0 };
  expect(() => studies.run({ ...options, plan: new Array<PlannedRun>(1) })).toThrow(TypeError);
  expect(() => studies.run({ ...options, parameters: new Array<object>(1), seeds: [1] })).toThrow(TypeError);
  expect(() => studies.replicate(new Array<StudyScenario>(1), [1])).toThrow(TypeError);
  expect(() => studies.design({ axes: new Array<StudyAxis>(1) })).toThrow(TypeError);
  const values = [1, 2, 3];
  delete values[1];
  expect(() => studies.design({ axes: [{ name: "rate", values }] })).toThrow(TypeError);
});

test("Study replication rejects seed holes even when an index is inherited", () => {
  const scenarios = [{ id: "scenario", index: 0, parameters: {} }];
  const seeds = new Array<number>(1);
  expect(() => studies.replicate(scenarios, seeds)).toThrow(TypeError);
  const prototype = Object.create(Array.prototype);
  Object.defineProperty(prototype, "0", { value: 17 });
  Object.setPrototypeOf(seeds, prototype);
  expect(() => studies.replicate(scenarios, seeds)).toThrow(TypeError);
  expect(studies.replicate(scenarios, [17, 3]).map(run => run.seed)).toEqual([17, 3]);
  expect(() => studies.replicate(scenarios, [17, 17])).toThrow(RangeError);
});

test("CORE-09: subnormal weights match scaled weights and consume the same draws", () => {
  const population = [1, 2, 0];
  for (const replace of [false, true]) {
    const actual = Random.create({ seed: 0 });
    const expected = actual.copy();
    const settings = { sampleCount: 8, replace };
    expect(actual.sample(population, { ...settings, weight: value => value * Number.MIN_VALUE }))
      .toEqual(expected.sample(population, { ...settings, weight: value => value }));
    expect(actual.state).toEqual(expected.state);
  }
});

test("CORE-10: triangular draws stay inside their bounds and consume one uniform", () => {
  // The first continuation word is zero and produces a zero uniform.
  const actual = Random.create({ seed: -0x6d2b79f5 });
  const expected = actual.copy();
  expect(expected.number()).toBe(0);
  expect(actual.number({ distribution: "triangular", min: 0.1, mode: 0.1, max: 1 })).toBe(0.1);
  expect(actual.state).toEqual(expected.state);
});

test("CORE-10: extreme gamma rates preserve the scaled result and continuation", () => {
  const actual = Random.create({ seed: 1 });
  const expected = actual.copy();
  const ordinary = expected.number({ distribution: "gamma", shape: 0.1, rate: 1 });
  const rate = 1e-310;
  const extreme = actual.number({ distribution: "gamma", shape: 0.1, rate });
  expect(extreme / (ordinary / rate)).toBeCloseTo(1, 13);
  expect(actual.state).toEqual(expected.state);
});

test("CORE-11: descriptive statistics retain small terms and scale extreme spread", () => {
  expect(stats.describe([1e16, 1, -1e16]).sum).toBe(1);
  expect(stats.describe([1e16, 1e16 + 2]).variance).toBe(1);
  expect(stats.describe([-1e154, 1e154])).toMatchObject({
    mean: 0, variance: 1e308, standardDeviation: 1e154,
  });
  expect(stats.describe([-1e154, 1e154, 0], { sample: true }).variance).toBe(1e308);
  expect(stats.describe([-1e-200, 1e-200])).toMatchObject({ variance: 0, standardDeviation: 1e-200 });
  expect(() => stats.describe([-1e200, 1e200])).toThrow(RangeError);
});

test("CORE-11: replication summaries retain small means and finite standard deviations", () => {
  function summarize(values: readonly number[]) {
    const result = studies.run({
      parameters: [{}],
      seeds: values.map((_, index) => index),
      stepCount: 0,
      create: (_parameters, seed) => ({ ...counter(), count: values[seed]! }),
      measure: model => model.count,
    });
    return studies.summarize(result, outcome => outcome.samples[0]?.measurement)[0]!;
  }
  expect(summarize([1e16, 1, -1e16]).mean).toBe(1 / 3);
  const maximum = Number.MAX_VALUE;
  expect(summarize([maximum, maximum, maximum])).toMatchObject({
    mean: maximum, sampleStandardDeviation: 0,
  });
  const maximumSpacing = 2 ** 971;
  const almostNegativeMaximum = -(maximum - maximumSpacing);
  const cancellingValues = [maximum, maximum, -maximum, almostNegativeMaximum, 0, 0];
  for (const values of [
    cancellingValues,
    [...cancellingValues].reverse(),
    [maximum, -maximum, 0, maximum, almostNegativeMaximum, 0],
  ]) {
    expect(summarize(values).mean).toBe(maximumSpacing / 6);
  }
  const expectedDeviation = Math.SQRT2 * 1e200;
  expect(summarize([-1e200, 1e200]).sampleStandardDeviation! / expectedDeviation).toBeCloseTo(1, 14);
});

test("CORE-11: roundoff in the squared-deviation correction produces zero spread", () => {
  const values = [1, 1 - Number.EPSILON / 2];
  expect(centeredSpread(values, 0, values.length)).toEqual({ variance: 0, standardDeviation: 0 });
});

test("CORE-13: activation rejects unknown options and non-string kinds without side effects", () => {
  const world = World.create();
  const agents = [Agent.create(), Agent.create()];
  world.add(agents);
  const state = world.random.state;
  let calls = 0;
  const action = () => { calls += 1; return true; };
  const options = { oder: "fixed" } as unknown as ActivationOptions;
  const selector = { kind: new String("agents") } as unknown as ActivationSource<Agent>;
  expect(() => world.activate(agents, action, options)).toThrow(TypeError);
  expect(() => world.select(agents, action, options)).toThrow(TypeError);
  expect(() => world.activate(selector, action)).toThrow(TypeError);
  expect(() => world.select(selector, action)).toThrow(TypeError);
  expect(calls).toBe(0);
  expect(world.random.state).toEqual(state);
});

test("Activation and selection reject invalid selector properties before callbacks or draws", () => {
  const world = World.create();
  world.add([Agent.create(), Agent.create()]);
  const state = world.random.state;
  let getterReads = 0;
  let callbacks = 0;
  const action = () => { callbacks += 1; return true; };
  const typo = { kind: "agents", gruop: "a" } as const;
  const accessor = {
    kind: "agents",
    get group() { getterReads += 1; return "a"; },
  } as const;
  for (const selector of [typo, accessor]) {
    expect(() => world.activate(selector, action)).toThrow(TypeError);
    expect(() => world.select(selector, action)).toThrow(TypeError);
  }
  expect(() => world.activate({ kind: "agents" }, action, { ids: new Map() })).toThrow("ids is not yet supported");
  expect(() => world.activate({ kind: "agents" }, action, { groupOrder: ["a"] })).toThrow("groupOrder is not yet supported");
  expect(getterReads).toBe(0);
  expect(callbacks).toBe(0);
  expect(world.random.state).toEqual(state);
});

test("Activation and selection reject framework objects that are not World members", () => {
  const world = World.create();
  const state = world.random.state;
  const action = () => { throw new Error("Unexpected callback."); };
  const expected = new TypeError("Expected a World member, iterable or kind selector.");

  for (const object of [Graph.create(), Grid.create({ x: 2, y: 2 }), world]) {
    const source = object as unknown as ActivationSource;
    expect(() => world.activate(source, action)).toThrow(expected);
    expect(() => world.select(source, action)).toThrow(expected);
  }
  expect(world.random.state).toEqual(state);
});

test("Activation and selection validate calls before starting a generator", () => {
  const world = World.create();
  const agent = world.add(Agent.create());
  let starts = 0;
  function* members() {
    starts += 1;
    yield agent;
    yield agent;
  }
  const source = members();
  const predicate = () => true;
  const foreignWorld = World.create();
  const foreignAgent = foreignWorld.add(Agent.create());
  expect(() => foreignWorld.activate(foreignAgent, caller => {
    world.activate(source, predicate, { caller });
  })).toThrow("Expired or foreign activation context");
  expect(() => world.activate(source, predicate, { ids: new Map() })).toThrow("ids is not yet supported");
  expect(() => world.activate(source, predicate, { groupOrder: [] })).toThrow("groupOrder is not yet supported");
  expect(() => world.activate(source, 3 as never)).toThrow(TypeError);
  expect(() => world.activate(source, predicate, { order: "bad" as never })).toThrow("Unknown activation order");
  expect(() => world.activate(source, predicate, { order: "priority" })).toThrow(TypeError);
  expect(() => world.select(source, 3 as never)).toThrow(TypeError);
  expect(starts).toBe(0);
  expect(world.select(source, predicate)).toEqual([agent]);
  expect(starts).toBe(1);
  expect(activate(world, new Set([agent]), ({ self }) => self)).toEqual([agent]);
});

test("Activation shuffle draws once per position and preserves RNG continuation", () => {
  const random = Random.create({ seed: 19 });
  const continuation = random.copy();
  const world = World.create({ random });
  const agents = world.add([Agent.create(), Agent.create(), Agent.create(), Agent.create()]);
  const expected = [...agents];
  for (const index of [3, 2, 1]) {
    const selected = continuation.number({ min: 0, max: index + 1, integer: true });
    [expected[index], expected[selected]] = [expected[selected]!, expected[index]!];
  }
  expect(world.activate(agents, ({ self }) => self)).toEqual(expected);
  expect(random.state).toEqual(continuation.state);
  expect(random.number()).toBe(continuation.number());
});

test("Store cancellation lets later waiting producers and consumers transfer in order", () => {
  const store = Store.create<string>({ capacity: 1 });
  store.add("first");
  const cancelledAddition = store.add("cancelled");
  const nextAddition = store.add("next");
  store.cancel(cancelledAddition);
  expect(cancelledAddition.status).toBe("cancelled");
  expect(store.request().value).toBe("first");
  expect(nextAddition.status).toBe("stored");
  expect(store.take()).toBe("next");

  const cancelledRequest = store.request();
  const nextRequest = store.request();
  store.cancel(cancelledRequest);
  store.add("last");
  expect(cancelledRequest.status).toBe("cancelled");
  expect(nextRequest.value).toBe("last");
});

test("Signal rejects reentrant mutations without changing value or pending waits", () => {
  const signal = Signal.create(0);
  const pending = signal.wait(value => value === 1);
  for (const mutate of [
    () => signal.set(2),
    () => signal.wait(() => false),
    () => signal.cancel(pending),
  ]) {
    const reentrant = signal.wait(value => {
      if (value === 1) mutate();
      return false;
    });
    expect(() => signal.set(1)).toThrow(TypeError);
    expect(signal.value).toBe(0);
    expect(pending.status).toBe("waiting");
    signal.cancel(reentrant);
  }
  signal.set(1);
  expect(pending.status).toBe("satisfied");
});
