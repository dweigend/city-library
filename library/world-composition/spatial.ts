import { bindSpace } from "../geometry/space.ts";
import { exactWrappedDifference } from "../polygon-layout/wrapped-difference.ts";
import { frameworkRecord } from "./lifecycle.ts";

/** Canonical Agent and Field positions may be exposed by framework accessors. */
export const spatial = /*#__PURE__*/ bindSpace(value => {
  const kind = frameworkRecord(value)?.kind;
  if (kind === undefined) return false;
  if (kind === "agent" || kind === "field") return true;
  throw new TypeError("Only Agent and Field identities are positions.");
}, exactWrappedDifference);
