import { bindBearing, direction } from "../geometry/direction.ts";
import { bindDisplacement } from "../geometry/displacement.ts";
import { bindDistance } from "../geometry/distance.ts";
import { bindMap } from "../geometry/mapping.ts";
import { bindNormalize } from "../geometry/normalization.ts";
import { area } from "../polygon-layout/planar/area.ts";
import { bounds } from "../polygon-layout/planar/bounds.ts";
import { bindContains } from "../polygon-layout/planar/contains.ts";
import { bindMerge } from "../polygon-layout/planar/merge.ts";
import { bindSplit } from "../polygon-layout/planar/split.ts";
import { spatial } from "./spatial.ts";

export type { Bounds } from "../geometry/mapping.ts";
export type { Space, Position, Vector, Orientation } from "../geometry/space.ts";
export type { PlanarPolygonShape } from "../polygon-layout/planar/polygon-input.ts";
export type { MergeResult } from "../polygon-layout/planar/merge.ts";
export type { SplitResult } from "../polygon-layout/planar/split.ts";
export type {
  PlanarXY, PlanarPolygon, PlanarGeometry, PlanarJson, PlanarFeature, PlanarDataset,
} from "../polygon-layout/planar/types.ts";

const displacement = /*#__PURE__*/ bindDisplacement(spatial);

/** Headless geometry and spatial calculations. */
export const geometry = /*#__PURE__*/ Object.freeze({
  direction,
  normalize: /*#__PURE__*/ bindNormalize(spatial.tryNormalizePosition),
  displacement,
  distance: /*#__PURE__*/ bindDistance(displacement),
  bearing: /*#__PURE__*/ bindBearing(displacement),
  map: /*#__PURE__*/ bindMap(spatial.position),
  contains: /*#__PURE__*/ bindContains(spatial.position),
  bounds,
  area,
  merge: /*#__PURE__*/ bindMerge(spatial.position),
  split: /*#__PURE__*/ bindSplit(spatial.position),
});
