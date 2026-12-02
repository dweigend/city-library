import { validateOptions } from "./validate-options.ts";
import { collectionGuard } from "./collections.ts";
import { bindEdge, type Edge } from "./edge.ts";
import { isConnectingEdge, direction, opposite, type Direction } from "./queries.ts";
import { reachable, traverse, type TraversalRecord } from "./algorithms/traversal.ts";
import { components, type ComponentMode } from "./algorithms/connectivity.ts";
import { distances, allDistances, distanceSummary, type DistanceOptions, type DistanceSummary, type SummaryOptions } from "./algorithms/distances.ts";
import { analyze, type AnalysisOptions } from "./algorithms/analysis.ts";
import { validateGenerator, type GeneratorOptions } from "./generators/options.ts";
import { planGenerator } from "./generators/planning.ts";
import type { GeneratorSpatialOperations } from "./generators/spatial.ts";
import type { IsRandom } from "./generators/validation.ts";
import { bindCopy, type PreparedCopy } from "./copy.ts";

interface EdgeOptions<N extends object, E extends object> {
  from: N; to: N; directed?: boolean; key?: string; state?: E;
}
/**
 * Topology and lifecycle owner for canonical object nodes and Edges.
 * Collections iterate in insertion order; structural changes during an
 * active iteration or query callback throw. Query results are detached.
 */
export interface Graph<N extends object, E extends object, R> {
  /** Whether several edges may join the same endpoints; such edges carry keys. */
  readonly parallel: boolean;
  readonly selfLoops: boolean;
  /** Adding a current member returns it unchanged; deleting a node removes its incident edges. */
  readonly nodes: Iterable<N> & { readonly size: number; add(node: N): N; delete(node: N): void };
  readonly edges: Iterable<Edge<N, E, R>> & {
    readonly size: number;
    /**
     * Connects two current members with a copy of `state` or the graph's edgeState.
     * Simple graphs return an existing matching edge; parallel graphs return the
     * edge of a supplied key that matches, or generate a decimal key.
     */
    add(options: EdgeOptions<N, E>): Edge<N, E, R>;
    has(edge: Edge<N, E, R>): boolean;
    /** Matching edges in insertion order; direction defaults to "out". */
    between(from: N, to: N, options?: { direction?: Direction }): readonly Edge<N, E, R>[];
  };
  hasNode(node: N): boolean;
  hasEdge(from: N, to: N): boolean;
  /** Distinct adjacent nodes in edge insertion order; direction defaults to "out". */
  neighbors(node: N, options?: { direction?: Direction }): readonly N[];
  /** Frozen discoveries in incident edge order. Defaults to breadth-first and outgoing edges. */
  traverse(options: { from: N; order?: "breadth" | "depth"; direction?: Direction; depth?: number }): readonly TraversalRecord<N, E, R>[];
  /** Frozen breadth-first node identities, excluding the source. */
  reachable(options: { from: N; direction?: Direction; depth?: number }): readonly N[];
  /** Members follow node insertion order; groups sort lexicographically by member indices. Mode defaults to "weak". */
  components(options?: { mode?: ComponentMode }): readonly (readonly N[])[];
  /** True for at most one node or exactly one component. */
  isConnected(options?: { mode?: Exclude<ComponentMode, "biconnected"> }): boolean;
  distances(options: DistanceOptions<N, E, R> & { from: N }): ReadonlyMap<N, number>;
  allDistances(options?: DistanceOptions<N, E, R>): ReadonlyMap<N, ReadonlyMap<N, number>>;
  distanceSummary(options?: SummaryOptions<N, E, R>): DistanceSummary<N>;
  analyze(options: AnalysisOptions<N, E, R>): ReadonlyMap<N, number>;
  /**
   * Adds generated edges among selected current members whose induced subgraph
   * is edgeless. Options are validated before any callback or random draw;
   * all edges are published together in planning order.
   */
  generate(options: GeneratorOptions<N, R>): readonly Edge<N, E, R>[];
  /**
   * Independent graph over the same canonical nodes with copied edge state.
   * "reverse" flips directed edges; "undirected" removes direction.
   */
  copy(options?: { nodes?: readonly N[]; edges?: readonly Edge<N, E, R>[]; direction?: "original" | "reverse" | "undirected" }): Graph<N, E, R>;
  /** Removes all edges and, unless edgesOnly is true, all nodes. */
  delete(options?: { edgesOnly?: boolean }): void;
}
interface GraphOptions<E extends object> { edgeState?: E; parallel?: boolean; selfLoops?: boolean }
function readFlag(value: unknown): boolean {
  if (value !== undefined && typeof value !== "boolean") throw new TypeError("Graph flags must be boolean.");
  return value ?? false;
}
export interface DeletionParticipant {
  validateWorld?(world: object): void;
  validate(): void;
  commit(): void;
}

interface GraphLifecycle {
  registerGraph(graph: object): void;
  frameworkAlive(value: unknown): boolean | undefined;
  frameworkOwner(value: object): object | undefined;
  edgeDeletionParticipants(edge: object): Iterable<DeletionParticipant>;
  markEdgeDeleted(edge: object): void;
  trackNodeDeletion(node: object, removal: DeletionParticipant, action: "add" | "delete"): void;
}

interface RemovalOperations<T> {
  validate(): void;
  dependents(target: T, graphWithAllEdgesScheduled?: object): Iterable<DeletionParticipant>;
  commit(target: T): void;
  validateWorld?: NonNullable<DeletionParticipant["validateWorld"]>;
}

/** References a removal target using operations shared by its graph. */
class GraphRemoval<T> implements DeletionParticipant {
  constructor(readonly target: T, readonly operations: RemovalOperations<T>) {}

  validateWorld(world: Parameters<NonNullable<DeletionParticipant["validateWorld"]>>[0]) {
    this.operations.validateWorld?.(world);
  }

  validate() {
    planRemoval([this], { validate: true });
  }

  commit() {
    // Agent validates all participants before committing any. Rebuild against
    // the remaining topology so a failed preflight retains no plan.
    commitRemovals(planRemoval([this]));
  }
}

function planRemoval(
  roots: Iterable<DeletionParticipant>,
  { validate = false, graphWithAllEdgesScheduled }: { validate?: boolean; graphWithAllEdgesScheduled?: object } = {},
): Set<DeletionParticipant> {
  // Appending dependents to the Set visits each target once in discovery order.
  const removals = new Set(roots);
  for (const removal of removals) {
    if (removal instanceof GraphRemoval) {
      if (validate) removal.operations.validate();
      for (const dependent of removal.operations.dependents(removal.target, graphWithAllEdgesScheduled))
        removals.add(dependent);
    } else if (validate) {
      removal.validate();
    }
  }
  return removals;
}

function commitRemovals(removals: Iterable<DeletionParticipant>) {
  for (const removal of removals) {
    if (removal instanceof GraphRemoval) removal.operations.commit(removal.target);
    else removal.commit();
  }
}

export function bindGraph<R>(
  lifecycle: GraphLifecycle,
  edge: Parameters<typeof bindEdge>[0],
  isRandom: IsRandom,
  spatial: GeneratorSpatialOperations,
) {
  const { registerGraph, frameworkAlive, frameworkOwner, edgeDeletionParticipants, markEdgeDeleted, trackNodeDeletion } = lifecycle;
  const { cloneEdgeState, createEdge } = bindEdge(edge);
  const prepareCopy = bindCopy(cloneEdgeState, frameworkAlive);

  function create<N extends object = object>(options?: { parallel?: boolean; selfLoops?: boolean }): Graph<N, {}, R>;
  function create<N extends object = object, E extends object = {}>(options: { edgeState: E; parallel?: boolean; selfLoops?: boolean }): Graph<N, E, R>;
  function create<N extends object, E extends object>(options: GraphOptions<E> = {}): Graph<N, E, R> {
    if (arguments.length > 1) throw new TypeError("Graph.create accepts one options record.");
    const settings = validateOptions(options, ["edgeState", "parallel", "selfLoops"]);
    const parallel = readFlag(settings.parallel);
    const selfLoops = readFlag(settings.selfLoops);
    const defaults = cloneEdgeState((Object.hasOwn(settings, "edgeState") ? settings.edgeState : {}) as E);
    return owner<N, E>(parallel, selfLoops, defaults);
  }
  /** One topology/lifecycle owner, also used for fully prepared independent copies. */
  function owner<N extends object, E extends object>(parallel: boolean, selfLoops: boolean, defaults: E, initial?: PreparedCopy<N, E>): Graph<N, E, R> {
    // Each incident set follows global edge insertion order at its node.
    const members = new Map<N, { removal: GraphRemoval<N>; incident: Set<Edge<N, E, R>> }>();
    const edges = new Map<Edge<N, E, R>, GraphRemoval<Edge<N, E, R>>>();
    const keys = new Map<string, Edge<N, E, R>>();
    const noIncidentEdges: ReadonlySet<Edge<N, E, R>> = new Set();
    const guard = collectionGuard();
    let nextKey = 0n;

    /** Parallel keys are decimal counters; caller-chosen keys are skipped. */
    function firstFreeKey(cursor: bigint): bigint {
      while (keys.has(String(cursor))) cursor += 1n;
      return cursor;
    }
    function incidentEdges(node: N): ReadonlySet<Edge<N, E, R>> {
      return members.get(node)?.incident ?? noIncidentEdges;
    }
    const edgeRemoval: RemovalOperations<Edge<N, E, R>> = {
      validate: guard.validate,
      dependents: (edge) => edgeDeletionParticipants(edge),
      commit(edge) {
        if (!edges.delete(edge)) return;
        members.get(edge.from)?.incident.delete(edge);
        if (edge.from !== edge.to) members.get(edge.to)?.incident.delete(edge);
        if (edge.key !== undefined) keys.delete(edge.key);
        markEdgeDeleted(edge);
      },
    };
    const nodeRemoval: RemovalOperations<N> = {
      validate: guard.validate,
      *dependents(node, graphWithAllEdgesScheduled) {
        if (graphWithAllEdgesScheduled === graph) return;
        for (const edge of incidentEdges(node)) yield edges.get(edge)!;
      },
      commit(node) {
        const membership = members.get(node);
        if (!membership) return;
        members.delete(node);
        trackNodeDeletion(node, membership.removal, "delete");
      },
      validateWorld(world) {
        const owner = frameworkOwner(graph);
        if (owner && owner !== world) throw new TypeError("Graph belongs to another World.");
      },
    };
    function publishEdge(edge: Edge<N, E, R>) {
      edges.set(edge, new GraphRemoval(edge, edgeRemoval));
      members.get(edge.from)!.incident.add(edge);
      if (edge.from !== edge.to) members.get(edge.to)!.incident.add(edge);
      if (edge.key !== undefined) keys.set(edge.key, edge);
    }

    function removeEdge(edge: Edge<N, E, R>) {
      const removal = edges.get(edge);
      if (removal) commitRemovals(planRemoval([removal], { validate: true }));
    }
    function removeNode(node: N) {
      const membership = members.get(node);
      if (membership) commitRemovals(planRemoval([membership.removal], { validate: true }));
    }
    function publishNode(node: N) {
      const removal = new GraphRemoval(node, nodeRemoval);
      members.set(node, { incident: new Set(), removal });
      trackNodeDeletion(node, removal, "add");
    }
    function requireEndpoints(from: N, to: N) {
      if (!members.has(from) || !members.has(to) || frameworkAlive(from) === false || frameworkAlive(to) === false)
        throw new TypeError("Edge endpoints must already be living graph members.");
    }
    function between(from: N, to: N, options?: { direction?: Direction }): readonly Edge<N, E, R>[] {
      const mode = direction(options);
      const matches: Edge<N, E, R>[] = [];
      for (const edge of incidentEdges(from))
        if (isConnectingEdge(edge, from, to, mode)) matches.push(edge);
      return Object.freeze(matches);
    }
    function existingSimpleEdge(from: N, to: N, directed: boolean): Edge<N, E, R> | undefined {
      for (const edge of incidentEdges(from)) {
        if (!isConnectingEdge(edge, from, to, "all")) continue;
        if (edge.directed !== directed) throw new TypeError("Mixed overlap requires parallel mode.");
        if (isConnectingEdge(edge, from, to, "out")) return edge;
      }
    }
    function connectivityMode(options: unknown, allowBiconnected: boolean): ComponentMode {
      const supplied = validateOptions(options, ["mode"]).mode;
      const mode = supplied === undefined ? "weak" : supplied;
      if (mode !== "weak" && mode !== "strong" && !(allowBiconnected && mode === "biconnected"))
        throw new TypeError("Invalid graph connectivity mode.");
      return mode as ComponentMode;
    }
    const graph: Graph<N, E, R> = {
      parallel, selfLoops,
      nodes: Object.freeze({
        get size() { return members.size; },
        add(node: N) {
          if ((typeof node !== "object" && typeof node !== "function") || node === null) throw new TypeError("Graph nodes must be objects.");
          if (frameworkAlive(node) === false) throw new TypeError("Deleted framework node.");
          const nodeOwner = frameworkOwner(node);
          const graphOwner = frameworkOwner(graph);
          if (nodeOwner && graphOwner && nodeOwner !== graphOwner)
            throw new TypeError("Graph node belongs to another World.");
          if (members.has(node)) return node;
          guard.validate();
          publishNode(node);
          return node;
        },
        delete: removeNode,
        [Symbol.iterator]: () => guard.iterate(members.keys()),
      }),
      edges: Object.freeze({
        get size() { return edges.size; },
        add(options: EdgeOptions<N, E>) {
          const { from, to, directed, state, requestedKey } = guard.read(() => {
            const values = validateOptions(options, ["from", "to", "directed", "key", "state"]);
            const from = values.from as N;
            const to = values.to as N;
            requireEndpoints(from, to);
            if (!selfLoops && from === to) throw new TypeError("Self loops require explicit opt-in.");
            const directed = readFlag(values.directed);
            if (!parallel && Object.hasOwn(values, "key")) throw new TypeError("Simple edges have no key.");
            const requestedKey = values.key;
            if (requestedKey !== undefined && (typeof requestedKey !== "string" || requestedKey.length === 0))
              throw new TypeError("Edge key must be a nonempty string.");
            const state = cloneEdgeState((values.state === undefined ? defaults : values.state) as E);
            return { from, to, directed, state, requestedKey };
          });
          requireEndpoints(from, to);
          let key = requestedKey;
          if (parallel && key !== undefined) {
            const existing = keys.get(key);
            if (existing) {
              if (existing.directed !== directed || !isConnectingEdge(existing, from, to, "out")) throw new TypeError("Edge key already identifies another connection.");
              return existing;
            }
          }
          if (!parallel) {
            const existing = existingSimpleEdge(from, to, directed);
            if (existing) return existing;
          }
          guard.validate();
          if (parallel && key === undefined) {
            nextKey = firstFreeKey(nextKey);
            key = String(nextKey++);
          }
          const edge = createEdge(graph, { from, to, directed, key, state }, removeEdge);
          publishEdge(edge);
          return edge;
        },
        has: (edge: Edge<N, E, R>) => edges.has(edge),
        between,
        [Symbol.iterator]: () => guard.iterate(edges.keys()),
      }),
      hasNode: (node) => members.has(node),
      hasEdge(from, to) {
        for (const edge of incidentEdges(from))
          if (isConnectingEdge(edge, from, to, "out")) return true;
        return false;
      },
      neighbors(node, options) {
        const mode = direction(options);
        const membership = members.get(node);
        if (!membership) throw new TypeError("Expected a current graph node.");
        const result = new Set<N>();
        for (const edge of membership.incident) {
          const neighbor = opposite(edge, node, mode);
          if (neighbor !== undefined) result.add(neighbor);
        }
        return Object.freeze([...result]);
      },
      traverse(options) {
        return guard.read(() => traverse(graph.hasNode, incidentEdges, options));
      },
      reachable(options) {
        return guard.read(() => reachable(graph.hasNode, incidentEdges, options));
      },
      components(options = {}) {
        const mode = connectivityMode(options, true);
        return components([...members.keys()], [...edges.keys()], mode);
      },
      isConnected(options = {}) {
        const mode = connectivityMode(options, false);
        const nodes = [...members.keys()];
        return nodes.length <= 1 || components(nodes, [...edges.keys()], mode).length === 1;
      },
      distances(options) { return distances([...members.keys()], graph.edges, options); },
      allDistances(options = {}) { return allDistances([...members.keys()], graph.edges, options); },
      distanceSummary(options = {}) { return distanceSummary([...members.keys()], graph.edges, options); },
      analyze(options) { return analyze([...members.keys()], graph.edges, options); },
      copy(options = {}) {
        return guard.read(() => {
          const prepared = prepareCopy({ nodes: [...members.keys()], edges: [...edges.keys()], defaults, parallel, selfLoops }, options);
          return owner(prepared.parallel, prepared.selfLoops, prepared.defaults, prepared);
        });
      },
      generate(options) {
        // Reject enclosing readers before any planning callback or draw.
        guard.validate();
        const config = validateGenerator(options, isRandom, spatial);
        const selected = new Set(config.nodes);
        for (const node of config.nodes) if (!members.has(node)) throw new TypeError("Generator nodes must be current graph members.");
        for (const edge of edges.keys()) if (selected.has(edge.from) && selected.has(edge.to)) throw new TypeError("Selected induced subgraph must be edgeless.");
        // Reject defaults that reference deleted components before any planning callback or draw.
        cloneEdgeState(defaults);
        const prepared = guard.read(() => {
          const connections = planGenerator(config, spatial);
          // A callback may have deleted a referenced component outside this graph;
          // clone once even without connections so that deletion is still rejected.
          const first = cloneEdgeState(defaults);
          const states = connections.map((_, index) => index === 0 ? first : cloneEdgeState(defaults));
          return { connections, states };
        });
        guard.validate();
        let cursor = nextKey;
        const created = prepared.connections.map(([from, to], index) => {
          let key: string | undefined;
          if (parallel) {
            cursor = firstFreeKey(cursor);
            key = String(cursor++);
          }
          const draft = { from: config.nodes[from]!, to: config.nodes[to]!, directed: config.directed, key, state: prepared.states[index]! };
          return createEdge(graph, draft, removeEdge);
        });
        // No caller code runs between complete materialization and publication.
        for (const edge of created) publishEdge(edge);
        nextKey = cursor;
        return Object.freeze(created);
      },
      delete(options = {}) {
        const edgesOnly = readFlag(validateOptions(options, ["edgesOnly"]).edgesOnly);
        if (edges.size === 0 && (edgesOnly || members.size === 0)) return;
        const roots: DeletionParticipant[] = [...edges.values()];
        if (!edgesOnly) for (const { removal } of members.values()) roots.push(removal);
        commitRemovals(planRemoval(roots, { validate: true, graphWithAllEdgesScheduled: graph }));
      },
    };
    registerGraph(graph);
    if (initial) {
      // Preparation already completed every caller-controlled reflection and
      // liveness check. Materialize before registering ANY Agent membership hook.
      const created = initial.edges.map(draft => createEdge(graph, draft, removeEdge));
      for (const node of initial.nodes) graph.nodes.add(node);
      for (const edge of created) publishEdge(edge);
      // Fresh cursor intentionally remains zero; future allocation skips live keys.
    }
    return Object.freeze(graph);
  }

  return Object.freeze({ create });
}
