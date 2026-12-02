import { bindGeometry } from "../geometry/index.ts";
import { spatial } from "./spatial.ts";

export type { Space, Position, Vector, Orientation } from "../geometry/space.ts";
export type {
  Bounds, PlanarXY, PlanarPolygon, PlanarGeometry, PlanarJson, PlanarFeature,
  PlanarDataset, PlanarPolygonShape, MergeResult, SplitResult,
} from "../geometry/index.ts";

export const geometry = bindGeometry(spatial);
