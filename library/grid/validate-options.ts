// Duplicated helpers: world-composition/state.ts, geometry/space.ts. See tests/duplicated-helpers.test.ts.
/** Own string-keyed data descriptors; symbol keys and accessors reject. */
function dataEntries(value: object): [string, PropertyDescriptor][] {
  return Reflect.ownKeys(value).map((key) => {
    if (typeof key !== "string") throw new TypeError("Symbol keys are unsupported.");
    // The key was just reported by Reflect.ownKeys on the same object.
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    if (!("value" in descriptor)) throw new TypeError("Accessors are unsupported.");
    return [key, descriptor];
  });
}
/** True for objects whose prototype is Object.prototype or null. */
export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
/**
 * Copies the own data properties of a plain options record into a
 * null-prototype record, so later reads cannot reach caller getters.
 * @throws TypeError for non-plain records, symbol keys, accessors or keys outside `keys`.
 */
export function validateOptions(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!isPlainRecord(value)) throw new TypeError("Expected a plain options record.");
  const result = Object.create(null) as Record<string, unknown>;
  for (const [key, descriptor] of dataEntries(value)) {
    if (!keys.includes(key)) throw new TypeError(`Unknown option: ${key}`);
    result[key] = descriptor.value;
  }
  return result;
}

/** Validates a finite numeric value without coercion. */
export function finite(value: unknown, name = "Value"): number {
  if (typeof value !== "number") throw new TypeError(`${name} must be numeric.`);
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite.`);
  return value;
}
