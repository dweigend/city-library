import type { bindDisplacement, DisplacementOptions } from "./displacement.ts";
import { finite, type Position } from "./space.ts";

export function bindDistance(displacement: ReturnType<typeof bindDisplacement>) {
  /**
   * Measure a finite Euclidean displacement; hard-boundary measurements do not clip their endpoints.
   * Wrap axes use the shortest wrapped displacement unless `wrap` is false (default true).
   */
  function distance(from: Position, to: Position, options: DisplacementOptions): number {
    if (arguments.length !== 3) throw new TypeError("Distance requires two positions and spatial options.");
    const { x, y, z } = displacement(from, to, options);
    const length = z === undefined ? Math.hypot(x, y) : Math.hypot(x, y, z);
    return finite(length, "Distance");
  }

  return distance;
}
