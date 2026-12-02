import assert from "node:assert/strict";
import { defineUI } from "../../ui/index.ts";
import { model } from "../../models/voting/model.ts";

let creations = 0;
const definition = {
  ...model,
  create(options?: Parameters<typeof model.create>[0]) {
    creations++;
    return model.create(options);
  },
};

const entry = defineUI(definition, {
  setup: ["seed"],
  live: {
    changeVote: {
      set(instance, value) {
        const enabled: boolean = value;
        instance.setRules({ changeVote: enabled });
      },
    },
  },
  monitors: [{ label: "Tick", value: state => state.tick, format: (value: number) => value.toFixed(0) }],
  views: [],
});
assert.equal(creations, 0);
assert.equal(typeof entry.mount, "function");

function checkAuthoringTypes() {
  defineUI(model, {
    // @ts-expect-error Setup keys must exist in the model inputs.
    setup: ["missing"],
    views: [],
  });
  defineUI(model, {
    live: { changeVote: { set(instance, value) {
      // @ts-expect-error A keyed boolean setter must retain the model's parameter type.
      const text: string = value;
      instance.setRules({ changeVote: value });
      void text;
    } } },
    views: [],
  });
}
void checkAuthoringTypes;
