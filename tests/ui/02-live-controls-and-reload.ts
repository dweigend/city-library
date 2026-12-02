import assert from "node:assert/strict";
import { createSession, type SessionState } from "../../ui/svelte/session.ts";
import { model } from "../../models/wealth-distribution/model.ts";

const changes: number[] = [];
const session = createSession(model, {
  setup: ["personCount"],
  live: { growthAmount: { set(instance, value) {
    changes.push(value);
    instance.setRules({ growthAmount: value });
  } } },
  monitors: [
    { label: "People", value: state => state.personCount },
    { label: "Tick", value: state => state.tick },
  ],
  views: [],
});
let state!: SessionState;
const unsubscribe = session.subscribe(value => { state = value; });
try {
  assert.equal(state.initialized, false);
  session.setDraft("personCount", 2);
  session.initialize();
  assert.deepEqual(state.monitors.map(monitor => monitor.value), [2, 0]);

  session.setLive("growthAmount", 3);
  assert.deepEqual(changes, [3]);
  assert.equal(state.liveDraft.growthAmount, 3);
  session.step(1);
  assert.deepEqual(state.monitors.map(monitor => monitor.value), [2, 1]);

  session.setDraft("personCount", 4);
  assert.deepEqual(state.pending, ["personCount"]);
  assert.deepEqual(state.monitors.map(monitor => monitor.value), [2, 1]);
  session.initialize();
  assert.deepEqual(state.pending, []);
  assert.equal(state.epoch, 2);
  assert.equal(state.liveDraft.growthAmount, 3);
  assert.deepEqual(changes, [3]);
  assert.deepEqual(state.monitors.map(monitor => monitor.value), [4, 0]);
} finally {
  session.dispose();
  unsubscribe();
}
