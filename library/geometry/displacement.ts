import { normalizeSpace, type bindSpace, type Position, type Space } from "./space.ts";
import { validateOptions } from "./validate-options.ts";

export interface DisplacementOptions {
  space: Space;
  wrap?: boolean;
}

export function bindDisplacement(spatial: Pick<ReturnType<typeof bindSpace>, "position" | "displacement">) {
  /** Signed coordinate offsets, using the shortest displacement on wrapped axes by default. */
  return function displacement(from: Position, to: Position, options: DisplacementOptions): Position {
    if (arguments.length !== 3) throw new TypeError("Displacement requires two positions and spatial options.");
    const values = validateOptions(options, ["space", "wrap"]);
    const wrap = values.wrap === undefined ? true : values.wrap;
    if (typeof wrap !== "boolean") throw new TypeError("Wrap must be boolean.");
    const space = normalizeSpace(values.space);
    const start = spatial.position(from, space.dimensions);
    const end = spatial.position(to, space.dimensions);
    const delta = spatial.displacement(start, end, wrap ? space : undefined);
    // Adding positive zero canonicalizes negative zero on direct axes.
    return Object.freeze({ x: delta.x + 0, y: delta.y + 0, ...(delta.z === undefined ? {} : { z: delta.z + 0 }) });
  };
}
