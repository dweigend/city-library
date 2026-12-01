import assert from "node:assert/strict";
import { World, measurements, stats, storage, studies, type History } from "city-library";

const scenarios = studies.design({
  defaults: { residents: 1, visits: 1 },
  axes: [{ name: "residents", values: [1, 3] }, { name: "visits", values: [1, 2] }],
});
const plan = studies.replicate(scenarios, [1, 2]);
const measure = measurements.define((state: { served: number }) => ({ served: state.served }));
const result = studies.run({
  plan, stepCount: 2,
  create(parameters, seed) {
    const world = World.create();
    const state = { served: seed };
    return {
      world, state,
      step() { state.served += parameters.residents * parameters.visits; },
    };
  },
  measure: model => measure.read(model.state),
});

assert.deepEqual(result.outcomes.map(outcome => outcome.status), Array.from({ length: 8 }, () => "completed"));
assert.deepEqual(result.outcomes[0]?.samples.map(sample => [sample.step, sample.measurement.served]), [[0, 1], [1, 2], [2, 3]]);
const means = studies.summarize(result, outcome => outcome.samples.at(-1)?.measurement.served).map(summary => summary.mean!);
assert.deepEqual(means, [3.5, 5.5, 7.5, 13.5]);
assert.equal(stats.describe(means).median, 6.5);
assert.equal(stats.gini([0, 0, 2, 2]), 0.5);
assert.deepEqual(stats.histogram(means, { edges: [0, 7, 14] }).counts, [2, 2]);

const history: History = storage.history({ capacity: 2 });
for (const sample of result.outcomes[0]!.samples) history.add({ tick: sample.step, values: sample.measurement });
assert.deepEqual(history.samples.map(sample => [sample.tick, sample.values.served]), [[1, 2], [2, 3]]);
