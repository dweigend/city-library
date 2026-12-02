import type { Agent } from "../../agent/agent.ts";
import type { Field } from "../../grid/field.ts";
import type { Edge } from "../../graph/edge.ts";
import type { World } from "../world.ts";
export type WorldMember = Agent | Field<object, object> | Edge;
export type ActivationMembersByKind = {
  agents: World["agents"][number];
  fields: World["grids"][number]["fields"][number];
  edges: Edge;
};
export type ActivationSelector<K extends keyof ActivationMembersByKind = keyof ActivationMembersByKind> = {
  readonly kind: K;
  readonly group?: string;
};
export type ActivationSelectorFor<T extends WorldMember> = {
  [K in keyof ActivationMembersByKind]: ActivationMembersByKind[K] extends T ? ActivationSelector<K> : never;
}[keyof ActivationMembersByKind];
/** A member, an iterable captured at entry or a live selector whose whole kind fits T. */
export type ActivationSource<T extends WorldMember = WorldMember> = T | Iterable<T> | ActivationSelectorFor<T>;
/** Scoped callback context; it expires when its callback returns, dies or throws. */
export interface ActivationContext<T extends WorldMember> {
  readonly world: World;
  readonly self: T;
  /** Self of the explicitly supplied outer context; undefined without `options.caller`. */
  readonly caller: WorldMember | undefined;
  /** Deletes self and ends the callback; fields cannot die. */
  die(): never;
}
export interface ActivationOptions<T extends WorldMember = WorldMember> {
  /** Defaults to "shuffle", which draws from `world.random`; "unsupported-interleaved-activation" rejects. */
  order?: "fixed" | "shuffle" | "priority" | "unsupported-interleaved-activation";
  /** Required by "priority"; lower finite values run first. */
  priority?: (member: T) => number;
  caller?: ActivationContext<WorldMember>;
  /** Reserved for interleaved activation; currently rejects. */
  ids?: ReadonlyMap<WorldMember, number>;
  /** Member-to-group mapping required by selectors with `group`. */
  groups?: ReadonlyMap<WorldMember, string>;
  /** Reserved for interleaved activation; currently rejects. */
  groupOrder?: readonly string[];
}
export type SelectionOptions = Pick<ActivationOptions, "caller" | "groups">;
