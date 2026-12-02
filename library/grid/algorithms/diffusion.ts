import { finite } from "../../geometry/space.ts";

export interface DiffusionSlots {
  readonly targets: Int32Array;
  readonly slotsPerField: number;
}

/**
 * One explicit diffusion step over values in a fixed field order.
 * Each value keeps `value * (1 - rate)` and sends an equal share of
 * `value * rate` to every neighborhood slot in the corresponding block;
 * repeated targets receive repeated shares. Accumulation follows source
 * order, then slot order, so floating-point results are reproducible.
 * @returns A new array; `values` is not changed.
 * @throws RangeError when any intermediate value is not finite.
 */
export function diffuseValues(
  values: readonly number[],
  rate: number,
  { targets, slotsPerField }: DiffusionSlots,
): number[] {
  // In a regular grid, every source is isolated from its neighbors only
  // when there is one cell. Avoid dividing its value into unrepresentable shares.
  if (values.length === 1) return [...values];
  const next = values.map((value) => finite(value * (1 - rate)));
  for (let source = 0; source < values.length; source++) {
    const share = finite((values[source]! * rate) / slotsPerField);
    const start = source * slotsPerField;
    for (let slot = start; slot < start + slotsPerField; slot++) {
      const target = targets[slot]!;
      next[target] = finite(next[target]! + share);
    }
  }
  return next;
}
