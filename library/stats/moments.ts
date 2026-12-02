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
  let residual = 0;
  let scale = 0;
  for (const value of values) {
    const difference = value - mean;
    scale = Math.max(scale, Math.abs(difference));
    residual += difference;
    squaredDeviations += difference * difference;
  }
  // The rounded mean can leave a nonzero average deviation. Remove its
  // contribution to the squared spread before applying the denominator.
  const variance = Math.max(0, squaredDeviations - (residual / values.length) * residual) / denominator;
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
  let normalizedResidual = 0;
  for (const value of values) {
    const difference = differenceOverflowed ? value / scale - mean / scale : (value - mean) / scale;
    normalizedResidual += difference;
    normalizedSquares += difference * difference;
  }
  const correctedSquares = Math.max(0, normalizedSquares - (normalizedResidual / values.length) * normalizedResidual);
  const normalizedVariance = correctedSquares / denominator;
  return {
    variance: (normalizedVariance * scale) * scale,
    standardDeviation: Math.sqrt(normalizedVariance) * scale,
  };
}
