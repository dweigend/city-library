const smallestNormalNumber = 2 ** -1022;

/** Neumaier summation retains small terms even when large terms cancel. */
export function compensatedSum(values: readonly number[], divisor = 1): number {
  let sum = 0;
  let correction = 0;
  for (const value of values) {
    const term = value / divisor;
    const next = sum + term;
    if (!Number.isFinite(next)) return next;
    correction += Math.abs(sum) >= Math.abs(term) ? (sum - next) + term : (term - next) + sum;
    sum = next;
  }
  return sum + correction;
}

/** Measures centered spread using a positive population or sample denominator. */
export function centeredSpread(values: readonly number[], mean: number, denominator: number) {
  let squaredDeviations = 0;
  let scale = 0;
  for (const value of values) {
    const difference = value - mean;
    scale = Math.max(scale, Math.abs(difference));
    squaredDeviations += difference * difference;
  }
  const variance = squaredDeviations / denominator;
  if (scale === 0 || (Number.isFinite(variance) && variance >= smallestNormalNumber)) {
    return { variance, standardDeviation: Math.sqrt(variance) };
  }

  // If subtraction overflowed, normalize the operands before subtracting.
  const differenceOverflowed = !Number.isFinite(scale);
  if (differenceOverflowed) {
    scale = Math.abs(mean);
    for (const value of values) scale = Math.max(scale, Math.abs(value));
  }
  let normalizedSquares = 0;
  for (const value of values) {
    const difference = differenceOverflowed ? value / scale - mean / scale : (value - mean) / scale;
    normalizedSquares += difference * difference;
  }
  const normalizedVariance = normalizedSquares / denominator;
  return {
    variance: (normalizedVariance * scale) * scale,
    standardDeviation: Math.sqrt(normalizedVariance) * scale,
  };
}
