import { validateOptions } from "../validate-options.ts";
import { polygonTwiceArea, readShape, roundedArea, type PlanarPolygonShape } from "./polygon-input.ts";

/** Net area, independent of winding; holes subtract and components add. */
export function area(options: { shape: PlanarPolygonShape }): number {
  const input = validateOptions(options, ["shape"]);
  const shape = readShape(input.shape);
  const polygons = shape.type === "Polygon" ? [shape.coordinates] : shape.coordinates;
  return roundedArea(polygons.reduce((sum, coordinates) => sum + polygonTwiceArea(coordinates), 0n));
}
