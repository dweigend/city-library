import { expect, test } from "bun:test";
import {
  Agenda, Agent, EventTrace, Random, World, run, stats, studies,
  type ActivationOptions, type ActivationSource, type PlannedRun, type StudyAxis, type StudyScenario,
} from "city-library";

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
  const expectedDeviation = Math.SQRT2 * 1e200;
  expect(summarize([-1e200, 1e200]).sampleStandardDeviation! / expectedDeviation).toBeCloseTo(1, 14);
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
