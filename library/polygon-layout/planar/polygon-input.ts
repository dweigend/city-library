import { coordinateUnit, roundedRatio } from "../binary64.ts";
import { point } from "./predicates.ts";
import type { PlanarGeometry, PlanarPolygon, PlanarXY } from "./types.ts";
import { array, field, polygon, record, xy } from "./validation.ts";

export type PlanarPolygonShape = PlanarPolygon | Extract<PlanarGeometry, { type: "MultiPolygon" }>;

/** Bounded polygon profile shared by area, merge and split. */
export const maximumPolygonPositions = 8192;
export const maximumPolygonRingPositions = 128;
const maximumPolygonCoordinate = 1e6;
const maximumPolygonComponents = 1024;

/** Cheap complete budget preflight before quadratic exact-ring validation. */
export function polygonPositionCount(value: unknown): number {
  const input = record(value);
  if (field(input, "type") !== "Polygon") throw new TypeError("Expected a Polygon.");
  const coordinates = array(field(input, "coordinates"), 1);
  let count = 0;
  for (const raw of coordinates) {
    const ring = array(raw, 4);
    if (ring.length > maximumPolygonRingPositions) throw new RangeError("Polygon ring exceeds 128 positions.");
    count += ring.length;
    if (count > maximumPolygonPositions) throw new RangeError("Polygon position budget exceeded.");
    for (const pair of ring) xy(pair, maximumPolygonCoordinate);
  }
  return count;
}

/** Shared bounded validation, detached from topology and its stateful consumers. */
export function readPolygon(value: unknown): PlanarPolygon {
  polygonPositionCount(value);
  const input = record(value);
  const rings = polygon(field(input, "coordinates"));
  // The preflight already bounds ordinary data; this guards the second, separate read.
  for (const ring of rings) {
    for (const point of ring) {
      if (Math.abs(point.x) > maximumPolygonCoordinate || Math.abs(point.y) > maximumPolygonCoordinate) {
        throw new RangeError("Polygon coordinate magnitude exceeds 1e6.");
      }
    }
  }
  return freezePolygon(rings.map(ring => ring.map(point => [point.x, point.y] as const)));
}

export function freezePolygon(coordinates: readonly (readonly PlanarXY[])[]): PlanarPolygon {
  const rings = coordinates.map(ring => Object.freeze(ring.map(pair => Object.freeze([pair[0], pair[1]] as const))));
  return Object.freeze({ type: "Polygon", coordinates: Object.freeze(rings) });
}

/** Reads a Polygon or a MultiPolygon whose components are each valid bounded polygons. */
export function readShape(value: unknown): PlanarPolygonShape {
  const input = record(value);
  const type = field(input, "type");
  if (type === "Polygon") return readPolygon(value);
  if (type !== "MultiPolygon") throw new TypeError("Area requires a Polygon or MultiPolygon.");
  const coordinates = array(field(input, "coordinates"), 1);
  if (coordinates.length > maximumPolygonComponents) throw new RangeError("Too many polygon components.");
  const inputs = coordinates.map(coordinates => ({ type: "Polygon", coordinates }));
  let count = 0;
  for (const shape of inputs) {
    count += polygonPositionCount(shape);
    if (count > maximumPolygonPositions) throw new RangeError("Shape position budget exceeded.");
  }
  const polygons = inputs.map(readPolygon);
  return Object.freeze({ type: "MultiPolygon", coordinates: Object.freeze(polygons.map(shape => shape.coordinates)) });
}

/** Exact twice-area in squared binary64 coordinate units. */
export function signedTwiceArea(ring: readonly PlanarXY[]): bigint {
  let sum = 0n;
  let first = point(...ring[0]!);
  for (let index = 1; index < ring.length; index++) {
    const second = point(...ring[index]!);
    sum += first.exactX * second.exactY - first.exactY * second.exactX;
    first = second;
  }
  return sum;
}

function absolute(value: bigint): bigint {
  return value < 0n ? -value : value;
}

/** Positive shell area minus hole areas, independent of winding. */
export function polygonTwiceArea(coordinates: PlanarPolygon["coordinates"]): bigint {
  const [shell, ...holes] = coordinates;
  return holes.reduce((area, hole) => area - absolute(signedTwiceArea(hole)), absolute(signedTwiceArea(shell!)));
}

const twiceAreaUnit = 2n * coordinateUnit * coordinateUnit;
export function roundedArea(twiceArea: bigint): number {
  const area = roundedRatio(twiceArea, twiceAreaUnit);
  if (!Number.isFinite(area) || area <= 0) {
    throw new RangeError("Polygon area cannot be represented as positive finite binary64.");
  }
  return area;
}

export function polygonArea(shape: PlanarPolygon): number {
  return roundedArea(polygonTwiceArea(shape.coordinates));
}
