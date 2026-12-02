import { validateOptions } from "./validate-options.ts";
import type { OrientationFrame } from "./orientation.ts";
import {
  createSpatial,
  type SpatialLifecycle,
  type SpatialMethods,
  type SpatialOperations,
  type SpatialOptions,
  type SpatialWorld,
} from "./spatial.ts";

interface AgentMembers<S extends object, W extends SpatialWorld> extends SpatialMethods<W> {
  /** Opaque process-local identity; never reused. */
  readonly id: string;
  /** False after `delete()`. */
  readonly alive: boolean;
  /** Owning World while attached. */
  readonly world: W | undefined;
  readonly x: number;
  readonly y: number;
  readonly z: number | undefined;
  /** Degrees in [0, 360); 0 points +Y and 90 points +X. */
  readonly heading: number;
  /** Degrees; undefined for XY Agents. */
  readonly pitch: number | undefined;
  /** Degrees; undefined for XY Agents. */
  readonly roll: number | undefined;
  /** Creates a detached living Agent with copied model state, position and orientation. */
  copy(): Agent<S, W>;
  /**
   * Idempotently deletes this Agent, removing World membership and incident
   * graph memberships. Rejects without changes while a participant, such as
   * active DES participation, blocks deletion.
   */
  delete(): void;
}
/** Model state `S` plus framework identity, lifecycle and spatial members. */
export type Agent<S extends object, W extends SpatialWorld> = S & AgentMembers<S, W>;
interface AgentLifecycle<W> extends SpatialLifecycle {
  issueId(): string;
  registerAgent(agent: object): {
    readonly alive: boolean;
    readonly world: W | undefined;
    delete(): void;
  };
  cloneAgentState<S extends object>(state: S): S;
}

export function bindAgent<W extends SpatialWorld>(lifecycle: AgentLifecycle<W>, operations: SpatialOperations) {
  const { issueId, registerAgent, cloneAgentState } = lifecycle;

  /**
   * Creates an Agent from a detached copy of plain model state. Position
   * defaults to the XY origin; orientation defaults to heading 0. Creation
   * consumes no randomness.
   * @throws TypeError for invalid arguments, unsupported state or reserved state keys.
   */
  function create(): Agent<{}, W>;
  function create<S extends object>(state: S, options?: SpatialOptions): Agent<S, W>;
  function create<S extends object>(
    state?: S,
    options: SpatialOptions = {},
  ): Agent<S, W> {
    if (
      arguments.length > 2 ||
      (arguments.length > 1 && arguments[1] === undefined)
    )
      throw new TypeError("Agent.create accepts state and spatial options.");
    const spatialOptions = validateOptions(options, [
      "position",
      "orientation",
    ]) as SpatialOptions;
    const modelState = cloneAgentState(arguments.length === 0 ? ({} as S) : (state as S));
    return createAgent(modelState, spatialOptions);
  }

  function createAgent<S extends object>(modelState: S, options: SpatialOptions, frame?: OrientationFrame): Agent<S, W> {
    const agent = Object.create(Object.getPrototypeOf(modelState)) as Agent<S, W>;
    Object.defineProperties(agent, Object.getOwnPropertyDescriptors(modelState));
    const record = registerAgent(agent);
    const spatial = createSpatial(agent, options, operations, lifecycle, frame);
    // Framework members are read-only descriptors. The map also tells `copy`
    // which own keys are not model state; spatial methods join it before use.
    const properties: PropertyDescriptorMap = {
      id: { value: issueId(), enumerable: true },
      alive: { get: () => record.alive, enumerable: true },
      world: { get: () => record.world, enumerable: true },
      x: { get: () => spatial.position().x, enumerable: true },
      y: { get: () => spatial.position().y, enumerable: true },
      z: { get: () => spatial.position().z, enumerable: true },
      heading: { get: () => spatial.orientation().heading, enumerable: true },
      pitch: { get: () => spatial.orientation().pitch, enumerable: true },
      roll: { get: () => spatial.orientation().roll, enumerable: true },
      copy: {
        value: function copy() {
          if (arguments.length)
            throw new TypeError("Agent.copy accepts no options.");
          lifecycle.requireLivingAgent(agent);
          const copiedState = Object.create(Object.getPrototypeOf(agent)) as S;
          for (const key of Reflect.ownKeys(agent)) {
            if (typeof key === "string" && Object.hasOwn(properties, key))
              continue;
            // Keys come from Reflect.ownKeys on the same object.
            Object.defineProperty(
              copiedState,
              key,
              Object.getOwnPropertyDescriptor(agent, key)!,
            );
          }
          return createAgent(cloneAgentState(copiedState), { position: spatial.position() }, spatial.copyOrientation());
        },
      },
      delete: {
        value: () => record.delete(),
      },
    };
    for (const [name, method] of Object.entries(spatial.methods))
      properties[name] = { value: method };
    Object.defineProperties(agent, properties);
    return agent;
  }

  return Object.freeze({ create });
}
