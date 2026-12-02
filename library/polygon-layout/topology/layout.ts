import { finite, validateOptions } from "../validate-options.ts";
import { classify, classifyMidpoint, hasSegmentContact, isEqualPoint, isOnSegment, point, type Point } from "../planar/predicates.ts";
import { array, field, polygon, record } from "../planar/validation.ts";
import type { PlanarPolygon, PlanarXY, ReadPosition } from "../planar/types.ts";

export type BoundarySegment = readonly [PlanarXY, PlanarXY];
/** Detached finite XY topology. Keys have meaning only within this layout. */
export interface Layout {
  /** Cell keys 0..n-1 in polygon order. */
  readonly cells: readonly number[];
  /** Frozen hole-free polygon of one cell. */
  polygon(options: { cell: number }): PlanarPolygon;
  /** Cells sharing at least one complete boundary edge, ascending. */
  neighbors(options: { cell: number }): readonly number[];
  /** First cell, in key order, whose closed polygon contains the position. */
  cellAt(options: { position: Parameters<ReadPosition>[0] }): number | undefined;
  /** Shared edges in the first cell's ring order; empty for non-neighbors. */
  sharedBoundary(options: { firstCell: number; secondCell: number }): readonly BoundarySegment[];
}
const layouts = new WeakSet<object>();
/** Internal admission guard: methods from caller-created records are never trusted. */
export function requireLayout(value: unknown): Layout {
  if (typeof value !== "object" || value === null || !layouts.has(value)) throw new TypeError("Expected a canonical topology layout.");
  return value as Layout;
}
/** Supported topology budget, shared by generated, authored and relaxed layouts. */
export const coordinateLimit = 1e6;
export const maximumCellCount = 1024;
export const maximumPositionCount = 8192;
const maximumRingPositionCount = 128;
function freezePolygon(rings: readonly (readonly Point[])[]): PlanarPolygon {
  return Object.freeze({ type: "Polygon", coordinates: Object.freeze(rings.map(ring => Object.freeze(ring.map(p => Object.freeze([p.x, p.y] as const))))) });
}
interface Box { minimumX: number; minimumY: number; maximumX: number; maximumY: number }
function boundingBox(ring: readonly Point[]): Box {
  let minimumX = Infinity;
  let minimumY = Infinity;
  let maximumX = -Infinity;
  let maximumY = -Infinity;
  for (const { x, y } of ring) {
    minimumX = Math.min(minimumX, x);
    minimumY = Math.min(minimumY, y);
    maximumX = Math.max(maximumX, x);
    maximumY = Math.max(maximumY, y);
  }
  return { minimumX, minimumY, maximumX, maximumY };
}
function hasBoxOverlap(a: Box, b: Box): boolean {
  return a.minimumX <= b.maximumX && b.minimumX <= a.maximumX && a.minimumY <= b.maximumY && b.minimumY <= a.maximumY;
}
const key = (p: Point): string => `${p.x},${p.y}`;
function edgeKey(a: Point, b: Point): string { const first = key(a), second = key(b); return first < second ? `${first}/${second}` : `${second}/${first}`; }
function isSameEdge(a: Point, b: Point, c: Point, d: Point): boolean { return (isEqualPoint(a, c) && isEqualPoint(b, d)) || (isEqualPoint(a, d) && isEqualPoint(b, c)); }
function isInsideSegment(a: Point, b: Point, p: Point): boolean { return !isEqualPoint(a, p) && !isEqualPoint(b, p) && isOnSegment(a, b, p); }
/** Once nonconforming contacts are excluded, each open edge stays in one region. */
function hasInteriorEdge(first: readonly Point[], second: readonly Point[]): boolean {
  for (let index = 0; index < first.length - 1; index++) {
    if (classifyMidpoint(second, first[index]!, first[index + 1]!) === 1) return true;
  }
  return false;
}
function validatePair(first: readonly Point[], second: readonly Point[]): void {
  for (let i = 0; i < first.length - 1; i++) for (let j = 0; j < second.length - 1; j++) {
    const a = first[i]!, b = first[i + 1]!, c = second[j]!, d = second[j + 1]!;
    if (!hasSegmentContact(a, b, c, d) || isSameEdge(a, b, c, d)) continue;
    if (isInsideSegment(a, b, c) || isInsideSegment(a, b, d) || isInsideSegment(c, d, a) || isInsideSegment(c, d, b))
      throw new RangeError("Unsupported nonconforming polygon edge contact.");
    if (!isEqualPoint(a, c) && !isEqualPoint(a, d) && !isEqualPoint(b, c) && !isEqualPoint(b, d))
      throw new RangeError("Polygon interiors overlap at crossing edges.");
  }
  if (first.some(p => classify(second, p) === 1) || second.some(p => classify(first, p) === 1)) throw new RangeError("Polygon interiors overlap.");
  if (hasInteriorEdge(first, second) || hasInteriorEdge(second, first)) throw new RangeError("Polygon interiors overlap.");
  // Shared edges can still enclose identical interiors with no strictly interior vertex.
  const allFirstBoundary = first.every(p => classify(second, p) === 0);
  const allSecondBoundary = second.every(p => classify(first, p) === 0);
  if (allFirstBoundary && allSecondBoundary) throw new RangeError("Duplicate polygon interiors overlap.");
  // A shared edge must have polygon interiors on opposite sides; exact winding
  // and endpoint direction make this independent of caller ring orientation.
  const firstSign = signedOrientation(first), secondSign = signedOrientation(second);
  for (let i = 0; i < first.length - 1; i++) for (let j = 0; j < second.length - 1; j++) {
    const a = first[i]!, b = first[i + 1]!, c = second[j]!, d = second[j + 1]!;
    if (!isSameEdge(a, b, c, d)) continue;
    if ((isEqualPoint(a, c) ? 1 : -1) * firstSign === secondSign) throw new RangeError("Polygon interiors overlap beside a shared edge.");
  }
}
function signedOrientation(ring: readonly Point[]): number {
  // Exact binary64 orientation at an extreme vertex determines simple-ring winding.
  let index = 0;
  for (let i = 1; i < ring.length - 1; i++) if (ring[i]!.x < ring[index]!.x || (ring[i]!.x === ring[index]!.x && ring[i]!.y < ring[index]!.y)) index = i;
  const count = ring.length - 1;
  const a = ring[(index + count - 1) % count]!, b = ring[index]!, c = ring[(index + 1) % count]!;
  const determinant = (b.exactX - a.exactX) * (c.exactY - a.exactY) - (b.exactY - a.exactY) * (c.exactX - a.exactX);
  return determinant > 0n ? 1 : -1;
}
export type CreateLayout = (polygons: readonly PlanarPolygon[], authored: boolean) => Layout;

/**
 * Constructs a canonical Layout. Generated polygons (`authored` false) are
 * trusted to conform; authored polygons are also checked pairwise for
 * overlaps and nonconforming contacts. Every input is validated against the
 * topology budget and copied before the layout is registered.
 */
export function createLayout(polygons: readonly PlanarPolygon[], authored: boolean, readPosition: ReadPosition): Layout {
  const rings = readRings(polygons);
  const boxes = rings.map(boundingBox);
  if (authored) for (let i = 0; i < rings.length; i++) for (let j = i + 1; j < rings.length; j++) if (hasBoxOverlap(boxes[i]!, boxes[j]!)) validatePair(rings[i]!, rings[j]!);
  const snapshots = rings.map(ring => freezePolygon([ring]));
  const { neighbors, boundaries } = indexSharedEdges(rings);
  const cells = Object.freeze(rings.map((_, index) => index));
  const empty = Object.freeze([]) as readonly BoundarySegment[];
  function cell(value: unknown): number {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value >= rings.length) throw new RangeError("Unknown layout cell key.");
    return value;
  }
  const layout: Layout = Object.freeze({
    cells,
    polygon(options: { cell: number }) { const values = validateOptions(options, ["cell"]); return snapshots[cell(values.cell)]!; },
    neighbors(options: { cell: number }) { const values = validateOptions(options, ["cell"]); return neighbors[cell(values.cell)]!; },
    cellAt(options: { position: Parameters<ReadPosition>[0] }) {
      const values = validateOptions(options, ["position"]), query = readPosition(values.position as Parameters<ReadPosition>[0], 2);
      if (Math.abs(query.x) > coordinateLimit || Math.abs(query.y) > coordinateLimit) throw new RangeError("Topology query magnitude exceeds 1e6.");
      const p = point(query.x, query.y);
      for (let i = 0; i < rings.length; i++) {
        const box = boxes[i]!;
        if (p.x < box.minimumX || p.x > box.maximumX || p.y < box.minimumY || p.y > box.maximumY) continue;
        if (classify(rings[i]!, p) >= 0) return i;
      }
      return undefined;
    },
    sharedBoundary(options: { firstCell: number; secondCell: number }) {
      const values = validateOptions(options, ["firstCell", "secondCell"]), first = cell(values.firstCell), second = cell(values.secondCell);
      return boundaries.get(`${first}/${second}`) ?? empty;
    },
  });
  layouts.add(layout);
  return layout;
}
/** Exact outer rings in input order, after shape, budget and magnitude checks. */
function readRings(polygons: readonly PlanarPolygon[]): (readonly Point[])[] {
  if (polygons.length < 1 || polygons.length > maximumCellCount) throw new RangeError("Layouts require 1..1024 cells.");
  let total = 0;
  return polygons.map(shape => {
    const input = record(shape);
    if (field(input, "type") !== "Polygon") throw new TypeError("Topology requires Polygon shapes.");
    const raw = array(field(input, "coordinates"), 1);
    for (const ring of raw) {
      const coordinates = array(ring, 4);
      if (coordinates.length > maximumRingPositionCount) throw new RangeError("Topology rings exceed 128 positions.");
      total += coordinates.length;
    }
    if (total > maximumPositionCount) throw new RangeError("Topology exceeds 8192 positions.");
    const checked = polygon(raw);
    if (checked.some(ring => ring.some(p => Math.abs(p.x) > coordinateLimit || Math.abs(p.y) > coordinateLimit))) throw new RangeError("Topology coordinate magnitude exceeds 1e6.");
    if (checked.length !== 1) throw new RangeError("Unsupported topology polygon holes.");
    return checked[0]!;
  });
}
/**
 * Frozen neighbor lists and shared boundary segments keyed "cell/other".
 * Each edge may border at most two cells.
 */
function indexSharedEdges(rings: readonly (readonly Point[])[]) {
  const neighbors: number[][] = rings.map(() => []);
  const boundaries = new Map<string, BoundarySegment[]>();
  const edges = new Map<string, { cell: number; other?: number; ownerCount: number }>();
  rings.forEach((ring, cell) => {
    for (let i = 0; i < ring.length - 1; i++) {
      const a = ring[i]!, b = ring[i + 1]!, edge = edgeKey(a, b), prior = edges.get(edge);
      if (!prior) { edges.set(edge, { cell, ownerCount: 1 }); continue; }
      if (++prior.ownerCount > 2) throw new RangeError("Unsupported nonmanifold polygon edge.");
      if (!neighbors[cell]!.includes(prior.cell)) { neighbors[cell]!.push(prior.cell); neighbors[prior.cell]!.push(cell); }
      prior.other = cell;
    }
  });
  rings.forEach((ring, cell) => {
    for (let i = 0; i < ring.length - 1; i++) {
      const a = ring[i]!, b = ring[i + 1]!, edge = edges.get(edgeKey(a, b))!;
      if (edge.other === undefined) continue;
      const other = edge.cell === cell ? edge.other : edge.cell;
      const pair = `${cell}/${other}`;
      let shared = boundaries.get(pair);
      if (!shared) { shared = []; boundaries.set(pair, shared); }
      shared.push(Object.freeze([Object.freeze([a.x, a.y] as const), Object.freeze([b.x, b.y] as const)] as const));
    }
  });
  const orderedNeighbors = neighbors.map(values => Object.freeze(values.sort((a, b) => a - b)));
  for (const segments of boundaries.values()) Object.freeze(segments);
  return { neighbors: orderedNeighbors, boundaries };
}
/** Square layouts accept `cellSize`; hex layouts accept `cellRadius` and `orientation`. */
export function generationOptions(value: unknown, sizeName: "cellSize" | "cellRadius"): { columnCount: number; rowCount: number; size: number; orientation: "pointy" | "flat" } {
  const hex = sizeName === "cellRadius";
  const values = validateOptions(value, ["columnCount", "rowCount", sizeName, ...(hex ? ["orientation"] : [])]);
  const columnCount = finite(values.columnCount), rowCount = finite(values.rowCount), size = finite(values[sizeName] ?? 1);
  if (!Number.isSafeInteger(columnCount) || !Number.isSafeInteger(rowCount) || columnCount < 1 || rowCount < 1 || columnCount * rowCount > maximumCellCount) throw new RangeError("Generation requires positive integer dimensions and at most 1024 cells.");
  if (size <= 0) throw new RangeError("Cell size must be positive.");
  const orientation = values.orientation ?? "pointy";
  if (orientation !== "pointy" && orientation !== "flat") throw new TypeError("Hex orientation must be pointy or flat.");
  return { columnCount, rowCount, size, orientation };
}
