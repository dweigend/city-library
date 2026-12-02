import { bindGraph, type DeletionParticipant, type Graph as CoreGraph } from "../graph/graph.ts";
import type { Edge as CoreEdge } from "../graph/edge.ts";
import type { GeneratorOptions as CoreGeneratorOptions } from "../graph/generators/options.ts";
import { finite, normalizeSpace } from "../geometry/space.ts";
import { frameworkComponent, frameworkOwner, frameworkRecord, issueId, registerFramework } from "./lifecycle.ts";
import { isRandom, type Random } from "./random.ts";
import { spatial } from "./spatial.ts";
import { cloneModelState } from "./state.ts";

export type Graph<N extends object = object, E extends object = {}> = CoreGraph<N, E, Random>;
export type Edge<N extends object = object, E extends object = {}> = CoreEdge<N, E, Random>;
export type GeneratorOptions<N> = CoreGeneratorOptions<N, Random>;

function trackNodeDeletion(node: object, participant: DeletionParticipant, action: "add" | "delete"): void {
  const record = frameworkRecord(node);
  if (!record) return;
  record.deletionParticipants[action](participant);
  frameworkRecord(frameworkComponent(node))?.deletionParticipants[action](participant);
}

export const Graph = bindGraph<Random>({
  registerGraph: graph => registerFramework(graph, "graph"),
  frameworkAlive: value => frameworkRecord(value)?.alive,
  frameworkOwner,
  // Graph removal only passes Edges that were registered before publication.
  edgeDeletionParticipants: edge => frameworkRecord(edge)!.deletionParticipants,
  markEdgeDeleted(edge) { frameworkRecord(edge)!.alive = false; },
  trackNodeDeletion,
}, {
  issueId,
  registerEdge: edge => registerFramework(edge, "edge"),
  cloneModelState,
}, isRandom, { finite, normalizeSpace, position: spatial.position, displacement: spatial.displacement });
