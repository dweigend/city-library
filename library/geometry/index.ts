import { direction } from "./direction.ts";
import { bindNormalize } from "./normalization.ts";
import { bindDistance } from "./distance.ts";
import { bindMap } from "./mapping.ts";
import { bindContains } from "./planar/contains.ts";
import { bounds } from "./planar/bounds.ts";
import { area } from "./planar/area.ts";
import { merge } from "./planar/merge.ts";
import { bindSplit } from "./planar/split.ts";
import type { bindSpace } from "./space.ts";

export type { PlanarXY, PlanarPolygon, PlanarGeometry, PlanarJson, PlanarFeature, PlanarDataset } from "./planar/types.ts";
export type { Bounds } from "./mapping.ts";
export type { PlanarPolygonShape } from "./planar/polygon-input.ts";
export type { MergeResult } from "./planar/merge.ts";
export type { SplitResult } from "./planar/split.ts";

/** Headless geometry and spatial calculations. */
export function bindGeometry(space: Pick<ReturnType<typeof bindSpace>, "position" | "displacement" | "tryNormalizePosition">) {
  const { position, tryNormalizePosition } = space;
  return Object.freeze({
    direction,
    normalize: bindNormalize(tryNormalizePosition),
    distance: bindDistance(space),
    map: bindMap(position),
    contains: bindContains(position),
    bounds,
    area,
    merge,
    split: bindSplit(position),
  });
}
