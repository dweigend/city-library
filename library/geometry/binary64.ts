/** Exact integer multiples of 2^-1074, decoded from ORIGINAL binary64 bits.
 * Subtractions/products below are BigInt operations, never rounded floats.
 * The buffer is call-local to decoding; there is no identity-validity cache.
 */
export function exactInteger(value: number): bigint {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  const bits = view.getBigUint64(0);
  const exponent = Number((bits >> 52n) & 2047n);
  const fraction = bits & ((1n << 52n) - 1n);
  const magnitude = exponent === 0 ? fraction : ((1n << 52n) | fraction) << BigInt(exponent - 1);
  return bits >> 63n ? -magnitude : magnitude;
}
/** Rounds an exact quotient to binary64, including subnormal ties. */
export function roundedRatio(numerator: bigint, denominator: bigint): number {
  if (numerator === 0n) return 0;
  const negative = numerator < 0n;
  const magnitude = negative ? -numerator : numerator;
  let exponent = magnitude.toString(2).length - denominator.toString(2).length;
  const belowPower = exponent >= 0
    ? magnitude < (denominator << BigInt(exponent))
    : (magnitude << BigInt(-exponent)) < denominator;
  if (belowPower) exponent--;
  const unitExponent = Math.max(exponent - 52, -1074);
  const scaledNumerator = unitExponent < 0 ? magnitude << BigInt(-unitExponent) : magnitude;
  const scaledDenominator = unitExponent > 0 ? denominator << BigInt(unitExponent) : denominator;
  let significand = scaledNumerator / scaledDenominator;
  const twiceRemainder = (scaledNumerator % scaledDenominator) * 2n;
  if (twiceRemainder > scaledDenominator || (twiceRemainder === scaledDenominator && significand % 2n !== 0n))
    significand++;
  const result = Number(significand) * 2 ** unitExponent;
  if (result === 0) return 0;
  return negative ? -result : result;
}

/** Integer units per coordinate unit (one binary64 subnormal step is 2^-1074). */
export const coordinateUnit = 1n << 1074n;
