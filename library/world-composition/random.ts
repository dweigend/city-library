import { bindRandom, type Random as RandomStream } from "../random/random.ts";
import { frameworkRecord, registerFramework } from "./lifecycle.ts";

export type Random = RandomStream;
export type { RandomOptions } from "../random/random.ts";
export type { RandomState } from "../random/continuation.ts";

export const Random = /*#__PURE__*/ bindRandom(random => registerFramework(random, "random"));

/** Recognizes a canonical stream created or copied by this library instance. */
export function isRandom(value: unknown): value is Random {
  return frameworkRecord(value)?.kind === "random";
}
