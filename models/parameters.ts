import type { Inputs } from "./definition.ts";

function parameterValues(
  options: object,
  label: "Options" | "Changes",
  allows: (key: string) => boolean,
) {
  if (
    typeof options !== "object" ||
    options === null ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(options))
  )
    throw new TypeError(`${label} must be a plain record.`);
  const values = new Map<string, unknown>();
  for (const key of Reflect.ownKeys(options)) {
    const descriptor = Object.getOwnPropertyDescriptor(options, key);
    if (!descriptor) continue;
    if (!("value" in descriptor))
      throw new TypeError(`${label} must contain data values.`);
    if (!descriptor.enumerable) continue;
    if (typeof key !== "string" || !allows(key))
      throw new TypeError(label === "Options" ? "Unknown model option." : "Unknown or setup-only change.");
    if (label === "Changes" && descriptor.value === undefined)
      throw new TypeError(`${key} must not be undefined.`);
    values.set(key, descriptor.value);
  }
  return values;
}

/** Validate factory setup against the same canonical descriptors used by forms. */
export function parseParameters<P extends object>(
  inputs: Inputs<P>,
  options: Partial<P> = {},
): P {
  const values = parameterValues(options, "Options", (key) => Object.hasOwn(inputs, key));
  return validateParameters(inputs, values);
}

function validateParameters<P extends object>(inputs: Inputs<P>, values: ReadonlyMap<string, unknown>): P {
  const entries: [string, unknown][] = [];
  for (const [key, raw] of Object.entries(inputs)) {
    const input = raw as {
      kind: string;
      default: unknown;
      min?: number;
      max?: number;
      step?: number;
      integer?: boolean;
      options?: readonly unknown[];
    };
    const provided = values.get(key);
    const value = provided === undefined ? input.default : provided;
    if (input.kind === "number") {
      if (typeof value !== "number")
        throw new TypeError(`${key} must be numeric.`);
      if (
        !Number.isFinite(value) ||
        (input.integer && !Number.isSafeInteger(value)) ||
        (input.min !== undefined && value < input.min) ||
        (input.max !== undefined && value > input.max)
      )
        throw new RangeError(`${key} is outside its allowed range.`);
      if (input.step !== undefined) {
        const quotient = (value - (input.min ?? 0)) / input.step;
        const tolerance = Math.min(1e-6, Math.max(1e-9, 4 * Number.EPSILON * Math.abs(quotient)));
        if (!Number.isFinite(quotient) || Math.abs(quotient - Math.round(quotient)) > tolerance)
          throw new RangeError(`${key} does not match its step.`);
      }
    } else if (input.kind === "boolean") {
      if (typeof value !== "boolean")
        throw new TypeError(`${key} must be boolean.`);
    } else {
      if (typeof value !== "string")
        throw new TypeError(`${key} must be text.`);
      if (input.kind === "choice" && !input.options!.includes(value))
        throw new RangeError(`${key} is not a supported choice.`);
    }
    entries.push([key, value]);
  }
  return Object.freeze(Object.fromEntries(entries)) as P;
}

export function validateStepCount(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000)
    throw new RangeError("Steps must be an integer from 0 to 1,000,000.");
}

/**
 * Validate a live change record against canonical descriptors before any mutation.
 * Omitted keys keep their current values; an explicitly supplied `undefined` is rejected.
 * Returns a new frozen parameter record; the caller assigns it only after success.
 */
export function updateParameters<P extends object, K extends keyof P & string>(
  inputs: Inputs<P>,
  current: P,
  changes: Partial<Pick<P, K>>,
  allowedKeys: readonly K[],
): P {
  const updates = parameterValues(changes, "Changes", (key) =>
    Object.hasOwn(inputs, key) && (allowedKeys as readonly string[]).includes(key),
  );
  const values = parameterValues(current, "Options", (key) => Object.hasOwn(inputs, key));
  for (const [key, value] of updates) values.set(key, value);
  return validateParameters(inputs, values);
}
