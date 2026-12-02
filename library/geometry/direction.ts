import type { bindDisplacement, DisplacementOptions } from "./displacement.ts";
import { validateOptions } from "./validate-options.ts";
import { finite, type Orientation, type Position } from "./space.ts";

/** A detached forward vector; pitch explicitly selects XYZ, and roll never changes forward. */
export function direction(orientation: Orientation): Position {
  if (arguments.length !== 1) throw new TypeError("Direction requires one orientation.");
  const values = validateOptions(orientation, ["heading", "pitch", "roll"]);
  const heading = finite(values.heading, "Heading");
  const xyz = values.pitch !== undefined;
  const pitch = xyz ? finite(values.pitch, "Pitch") : 0;
  if (values.roll !== undefined) {
    finite(values.roll, "Roll");
    if (!xyz) throw new TypeError("A rolled XYZ direction requires explicit pitch.");
  }
  const h = (heading % 360) * Math.PI / 180;
  const p = (pitch % 360) * Math.PI / 180;
  const cosPitch = Math.cos(p);
  return Object.freeze({
    x: Math.sin(h) * cosPitch,
    y: Math.cos(h) * cosPitch,
    ...(xyz ? { z: Math.sin(p) } : {}),
  });
}

export function bindBearing(displacement: ReturnType<typeof bindDisplacement>) {
  /** Heading clockwise from positive y and signed pitch above the XY plane, in degrees. */
  return function bearing(
    from: Position,
    to: Position,
    options: DisplacementOptions,
  ): { readonly heading?: number; readonly pitch?: number } | undefined {
    if (arguments.length !== 3) throw new TypeError("Bearing requires two positions and spatial options.");
    const { x, y, z } = displacement(from, to, options);
    if (x === 0 && y === 0) {
      if (z === undefined || z === 0) return undefined;
      return Object.freeze({ pitch: z > 0 ? 90 : -90 });
    }

    const degrees = Math.atan2(x, y) * 180 / Math.PI;
    const heading = (degrees < 0 ? degrees + 360 : degrees) % 360 + 0;
    if (z === undefined) return Object.freeze({ heading });

    // Scale before taking the horizontal norm to handle both huge and subnormal offsets.
    const scale = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
    const pitch = Math.atan2(z / scale, Math.hypot(x / scale, y / scale)) * 180 / Math.PI + 0;
    return Object.freeze({ heading, pitch });
  };
}
