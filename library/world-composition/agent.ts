import { bindAgent, type Agent as CoreAgent } from "../agent/agent.ts";
import { axes, finite, isEqualSpace, normalizeSpace } from "../geometry/space.ts";
import { deleteAgent, issueId, notifyMovement, registerFramework, requireAgent, requireLivingAgent } from "./lifecycle.ts";
import { spatial } from "./spatial.ts";
import { cloneModelState } from "./state.ts";
import type { World } from "./world.ts";

export type Agent<S extends object = {}> = CoreAgent<S, World>;

/** Framework member names that Agent model state must not define. */
const reservedAgentKeys = new Set([
  "id", "alive", "world", "x", "y", "z", "heading", "pitch", "roll", "copy", "delete",
  "move", "rotate", "distanceTo", "directionTo", "neighbors", "canMove", "gradient",
]);

export const Agent: ReturnType<typeof bindAgent<World>> = bindAgent<World>({
  issueId,
  notifyMovement,
  requireAgent,
  requireLivingAgent,
  registerAgent(agent) {
    const record = registerFramework(agent, "agent");
    return {
      get alive() { return record.alive; },
      get world() { return record.world; },
      delete: () => deleteAgent(record),
    };
  },
  cloneAgentState: state => cloneModelState(state, reservedAgentKeys, "Agent"),
}, {
  axes,
  finite,
  isEqualSpace,
  normalizeSpace,
  dimension: spatial.dimension,
  displacement: spatial.displacement,
  normalizePosition: spatial.normalizePosition,
  position: spatial.position,
  relativePosition: spatial.relativePosition,
});
