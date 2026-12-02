import { coordinateUnit, exactInteger, roundedRatio } from "./binary64.ts";

/** Reduces the exact binary64 difference to the half-open interval [-extent/2, extent/2). */
export function exactWrappedDifference(from: number, to: number, extent: number): number {
  const period = exactInteger(extent);
  let remainder = (exactInteger(to) - exactInteger(from)) % period;
  if (2n * remainder < -period) remainder += period;
  else if (2n * remainder >= period) remainder -= period;
  return roundedRatio(remainder, coordinateUnit);
}
