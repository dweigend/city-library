import assert from "node:assert/strict";
import { createSession, type SessionState } from "../../ui/svelte/session.ts";
import { model } from "../../models/wealth-distribution/model.ts";

const message = "Cannot format a stepped observation";
const session = createSession(model, {
  setup: ["personCount"],
  monitors: [{ label: "Tick", value: state => state.tick, format(value: number) {
    if (value > 0) throw new Error(message);
    return value.toFixed(2);
  } }],
  views: [],
});
let state!: SessionState;
const unsubscribe = session.subscribe(value => { state = value; });
try {
  session.setDraft("personCount", 2);
  session.initialize();
  assert.equal(state.monitors[0]?.value, "0.00");
  session.step(1);
  assert.equal(state.hasError, true);
  assert.equal(state.status, message);
  assert.equal((state.observation as ReturnType<ReturnType<typeof model.create>["read"]>).tick, 1);
  session.setDraft("personCount", 3);
  assert.equal(state.status, message);
  assert.deepEqual(state.pending, ["personCount"]);

  session.initialize();
  assert.equal(state.epoch, 2);
  assert.equal(state.hasError, false);
  assert.equal(state.status, "");
  assert.equal(state.monitors[0]?.value, "0.00");
} finally {
  session.dispose();
  unsubscribe();
}
