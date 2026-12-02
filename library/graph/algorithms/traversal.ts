import type { Edge } from "../edge.ts";
import { opposite, readDirection, type Direction } from "../queries.ts";
import { validateOptions } from "../validate-options.ts";

export interface TraversalRecord<N extends object, E extends object, R> {
  readonly node: N;
  readonly parent?: N;
  readonly edge?: Edge<N, E, R>;
  readonly depth: number;
}

type IncidentEdges<N extends object, E extends object, R> = (node: N) => ReadonlySet<Edge<N, E, R>>;
type TraversalOrder = "breadth" | "depth";

function traversalOrder(value: unknown): TraversalOrder {
  if (value === undefined) return "breadth";
  if (value === "breadth" || value === "depth") return value;
  throw new TypeError("Invalid graph traversal order.");
}

function depthLimit(value: unknown): number {
  if (value === undefined) return Infinity;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0)
    throw new TypeError("Traversal depth must be a nonnegative integer.");
  return value;
}

function walk<N extends object, E extends object, R>(
  incidentEdges: IncidentEdges<N, E, R>,
  from: N,
  order: TraversalOrder,
  direction: Direction,
  limit: number,
): TraversalRecord<N, E, R>[] {
  const pending: TraversalRecord<N, E, R>[] = [{ node: from, depth: 0 }];
  const records: TraversalRecord<N, E, R>[] = [];
  const seen = new Set<N>();
  const breadth = order === "breadth";
  const bestDepth = !breadth && limit < Infinity ? new Map<N, number>() : undefined;
  const recordIndex = bestDepth && new Map<N, number>();
  if (breadth) seen.add(from);
  let cursor = 0;

  while (cursor < pending.length) {
    const record = breadth ? pending[cursor++]! : pending.pop()!;
    // DFS discovers on pop, so the first branch can discover a queued sibling.
    if (bestDepth && recordIndex) {
      const previousDepth = bestDepth.get(record.node);
      if (previousDepth !== undefined && record.depth >= previousDepth) continue;
      bestDepth.set(record.node, record.depth);
      const existingIndex = recordIndex.get(record.node);
      if (existingIndex === undefined) {
        recordIndex.set(record.node, records.length);
        records.push(record);
      } else {
        records[existingIndex] = record;
      }
    } else {
      if (!breadth && seen.has(record.node)) continue;
      seen.add(record.node);
      records.push(record);
    }
    if (record.depth >= limit) continue;

    const incident = incidentEdges(record.node);
    const edges = breadth ? incident : [...incident].reverse();
    const nextDepth = record.depth + 1;
    for (const edge of edges) {
      const node = opposite(edge, record.node, direction);
      if (node === undefined) continue;
      if (bestDepth) {
        const known = bestDepth.get(node);
        if (known !== undefined && nextDepth >= known) continue;
      } else if (seen.has(node)) {
        continue;
      }
      pending.push({ node, parent: record.node, edge, depth: nextDepth });
      if (breadth) seen.add(node);
    }
  }

  return records;
}

function currentNode<N extends object>(value: unknown, hasNode: (node: N) => boolean): N {
  const node = value as N;
  if (!hasNode(node)) throw new TypeError("Expected a current graph node.");
  return node;
}

export function traverse<N extends object, E extends object, R>(
  hasNode: (node: N) => boolean,
  incidentEdges: IncidentEdges<N, E, R>,
  options: unknown,
): readonly TraversalRecord<N, E, R>[] {
  const settings = validateOptions(options, ["from", "order", "direction", "depth"]);
  const from = currentNode(settings.from, hasNode);
  const order = traversalOrder(settings.order);
  const direction = readDirection(settings.direction);
  const limit = depthLimit(settings.depth);
  return Object.freeze(walk(incidentEdges, from, order, direction, limit).map(record => Object.freeze(record)));
}

export function reachable<N extends object, E extends object, R>(
  hasNode: (node: N) => boolean,
  incidentEdges: IncidentEdges<N, E, R>,
  options: unknown,
): readonly N[] {
  const settings = validateOptions(options, ["from", "direction", "depth"]);
  const from = currentNode(settings.from, hasNode);
  const direction = readDirection(settings.direction);
  const limit = depthLimit(settings.depth);
  return Object.freeze(walk(incidentEdges, from, "breadth", direction, limit).slice(1).map(record => record.node));
}
