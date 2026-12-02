import {
  Agenda, Agent, EventTrace, Graph, Grid, Random, Resource, ServiceQueue, Signal, Store, World,
  continuous, geometry, run, stats, storage, studies, topology, twoPhase,
  type ActivationContext, type ActivationSource, type Edge, type Field, type Histogram, type History,
  type Layout, type LayoutField, type LayoutGrid, type MergeResult,
  type Position, type RandomState, type Space, type SplitResult, type Summary, type ThresholdCrossing, type Tick,
} from "city-library";

// Compile-only examples for the delivered signatures in docs/agent-loom/api-table.md.
function worldAndAgents() {
  const space: Space = { x: 10, y: 10, boundary: { x: "wrap", y: "hard" } };
  const world: World = World.create(space, { random: Random.create() });
  const agent: Agent<{ fuel: number }> = world.add(Agent.create({ fuel: 2 }, { position: { x: 1, y: 0 } }));
  const copy: Agent<{ fuel: number }> = agent.copy();
  const added: readonly Agent<{ fuel: number }>[] = world.add(new Set([copy]));
  const agents: readonly Agent[] = world.agents;
  const grids: readonly (Grid | LayoutGrid)[] = world.grids;
  const tick: Tick = world.tick;
  const value: number = tick.value;
  const fuel: number | undefined = world.activate(agent, ({ self }) => self.fuel);
  const fuelLevels: readonly (number | undefined)[] = world.activate(added, ({ self }) => self.fuel, {
    order: "priority",
    priority: (member) => member.fuel,
  });
  const living: readonly Agent[] = world.select({ kind: "agents" }, ({ self }) => self.alive);
  const neighbors: readonly Agent[] = agent.neighbors({ radius: 2 });
  const typedNeighbors: readonly Agent<{ fuel: number }>[] = agent.neighbors({ source: added, radius: 2 });
  const distance: number = agent.distanceTo(copy);
  const direction: { readonly heading: number; readonly pitch?: number } | undefined = agent.directionTo(copy);
  const advanced: void = run(world, () => agent.move({ by: { x: 1 } }), 2);
  const deleted: void = copy.delete();
  // @ts-expect-error Membership snapshots are readonly.
  world.grids.push(Grid.create());
  // @ts-expect-error Run accepts only synchronous steps.
  run(world, async () => {});
  return { agents, grids, value, fuel, fuelLevels, living, neighbors, typedNeighbors, distance, direction, advanced, deleted };
}

function activationSources(world: World, source: unknown, agent: Agent<{ fuel: number }>) {
  world.activate(source as ActivationSource<Agent>, ({ self }) => self.x);
  const agents: readonly Agent[] = world.select(source as ActivationSource<Agent>, ({ self }) => self.x > 0);
  const fields: readonly (Field | LayoutField)[] = world.select({ kind: "fields" }, ({ self }) => self.x > 0);
  const edges: readonly Edge[] = world.select({ kind: "edges" }, ({ self }) => self.directed);
  const explicitAgentXs: readonly (number | undefined)[] = world.activate<Agent, number>({ kind: "agents" }, ({ self }) => self.x);
  world.activate({ kind: "agents" }, ({ self }) => self.x);
  world.activate({ kind: "fields" }, ({ self }) => self.x);
  world.activate({ kind: "edges" }, ({ self }) => self.directed);
  void explicitAgentXs;

  const array = [agent];
  const set = new Set(array);
  const iterable: Iterable<typeof agent> = set;
  const singleFuel: number | undefined = world.activate(agent, ({ self }) => self.fuel);
  for (const members of [array, set, iterable]) {
    const fuel: readonly (number | undefined)[] = world.activate(members, ({ self }) => self.fuel);
    const selected: readonly (typeof agent)[] = world.select(members, ({ self }) => self.fuel > 0);
    void [fuel, selected];
  }
  const activate = <T extends Agent>(members: ActivationSource<T>, callback: (context: ActivationContext<T>) => number) =>
    world.activate(members, callback);
  const select = <T extends Agent>(members: ActivationSource<T>, predicate: (context: ActivationContext<T>) => boolean): readonly T[] =>
    world.select(members, predicate);
  activate(array, ({ self }) => self.fuel);
  select(set, ({ self }) => self.fuel > 0);
  // @ts-expect-error The World selector cannot guarantee a model-specific property.
  world.activate<typeof agent, number>({ kind: "agents" }, ({ self }) => self.fuel);
  // @ts-expect-error The World selector cannot guarantee a model-specific property.
  world.select<typeof agent>({ kind: "agents" }, ({ self }) => self.fuel > 0);
  return { agents, fields, edges, singleFuel };
}

function randomStream() {
  const random: Random = Random.create({ seed: 3, algorithm: "mulberry32" });
  const algorithm: "mulberry32" = random.algorithm;
  const checkpoint: RandomState = random.state;
  const uniform: number = random.number({ min: 0, max: 10, integer: true });
  const sample: { weight: number }[] = random.sample(new Set([{ weight: 1 }]), {
    sampleCount: 1,
    weight: (item) => item.weight,
  });
  const normal: number = random.number({ distribution: "normal", mean: 0, deviation: 1 });
  const exponential: number = random.number({ distribution: "exponential", mean: 2 });
  const poisson: number = random.number({ distribution: "poisson", mean: 2 });
  const triangular: number = random.number({ distribution: "triangular", min: 0, mode: 1, max: 3 });
  const gamma: number = random.number({ distribution: "gamma", shape: 2, rate: 1 });
  random.state = checkpoint;
  // @ts-expect-error The MT word stream is a target algorithm.
  Random.create({ algorithm: "mt-word-stream/1" });
  return { algorithm, uniform, sample, normal, exponential, poisson, triangular, gamma };
}

function graphQueries() {
  type Node = { name: string };
  type EdgeState = { cost: number };
  const graph: Graph<Node, EdgeState> = Graph.create<Node, EdgeState>({ edgeState: { cost: 1 } });
  const depot: Node = graph.nodes.add({ name: "Depot" });
  const park: Node = graph.nodes.add({ name: "Park" });
  const edge: Edge<Node, EdgeState> = graph.edges.add({ from: depot, to: park, directed: true });
  const nodes: Node[] = [...graph.nodes];
  const edges: Edge<Node, EdgeState>[] = [...graph.edges];
  const traversed: readonly {
    readonly node: Node; readonly parent?: Node; readonly edge?: Edge<Node, EdgeState>; readonly depth: number;
  }[] = graph.traverse({ from: depot, order: "depth", direction: "all", depth: 2 });
  const reachable: readonly Node[] = graph.reachable({ from: depot, direction: "in", depth: 1 });
  // @ts-expect-error The order must be "breadth" or "depth".
  graph.traverse({ from: depot, order: "dfs" });
  // @ts-expect-error Records in the traversal snapshot are readonly.
  graph.traverse({ from: depot })[0]!.depth = 1;
  // @ts-expect-error Reachability always uses breadth order.
  graph.reachable({ from: depot, order: "breadth" });
  // @ts-expect-error The reachability snapshot is readonly.
  graph.reachable({ from: depot }).push(park);
  const path: undefined = edge.path;
  const connected: boolean = graph.isConnected({ mode: "weak" });
  const cost = (connection: Edge<Node, EdgeState>) => connection.cost;
  const distances: ReadonlyMap<Node, number> = graph.distances({ from: depot, cost });
  const degree: ReadonlyMap<Node, number> = graph.analyze({ measure: "degree", direction: "all", weight: cost });
  const closeness: ReadonlyMap<Node, number> = graph.analyze({ measure: "closeness", direction: "out", cost });
  const betweenness: ReadonlyMap<Node, number> = graph.analyze({ measure: "betweenness", cost });
  const eigenvector: ReadonlyMap<Node, number> = graph.analyze({ measure: "eigenvector", weight: cost });
  const pageRank: ReadonlyMap<Node, number> = graph.analyze({ measure: "page-rank", damping: 0.85 });
  const reversed: Graph<Node, EdgeState> = graph.copy({ direction: "reverse" });
  // @ts-expect-error Closeness only accepts "in" or "out".
  graph.analyze({ measure: "closeness", direction: "all" });
  // @ts-expect-error Degree accepts a weight callback.
  graph.analyze({ measure: "degree", cost });
  return { nodes, edges, traversed, reachable, path, connected, distances, degree, closeness, betweenness, eigenvector, pageRank, reversed };
}

function spatialTools() {
  const space: Space = { x: 10, y: 10 };
  const grid: Grid<{ heat: number }> = Grid.create(space, { state: { heat: 0 } });
  const square: Layout = topology.square({ columnCount: 2, rowCount: 1 });
  const hex: Layout = topology.hex({ columnCount: 2, rowCount: 1, orientation: "flat" });
  const quads: Layout = topology.quadrilaterals({ ringCount: 1, random: Random.create() });
  const relaxed: Layout = topology.relax({ layout: quads, method: "square-target", iterationCount: 1 });
  const layoutGrid: LayoutGrid<{ heat: number }> = Grid.create({ layout: relaxed, state: { heat: 0 } });
  const shape = square.polygon({ cell: 0 });
  const point: Position = { x: 0.5, y: 0.5 };
  const area: number = geometry.area({ shape });
  const contains: boolean = geometry.contains(shape, point);
  const merged: MergeResult = geometry.merge({ layout: square, cells: [0, 1] });
  const split: SplitResult = geometry.split({ shape, point, direction: { x: 0, y: 1 } });
  const distance: number = geometry.distance(point, { x: 1, y: 1 }, { space });
  const displacement: Position = geometry.displacement(point, { x: 1, y: 1 }, { space, wrap: false });
  const bearing: { readonly heading?: number; readonly pitch?: number } | undefined =
    geometry.bearing(point, { x: 1, y: 1 }, { space });
  // @ts-expect-error Displacement requires a space in its options.
  geometry.displacement(point, point, { wrap: false });
  // @ts-expect-error Displacement coordinates are readonly.
  geometry.displacement(point, point, { space }).x = 0;
  // @ts-expect-error Wrap is boolean.
  geometry.bearing(point, point, { space, wrap: "hard" });
  // @ts-expect-error Bearing angles are readonly.
  geometry.bearing(point, point, { space })!.heading = 0;
  const mapped: { readonly x: number; readonly y: number } = geometry.map(point, {
    from: [0, 1, 0, 1],
    to: [0, 10, 0, 10],
    mode: "independent-axes",
  });
  return { grid, hex, layoutGrid, area, contains, merged, split, distance, displacement, bearing, mapped };
}

function eventTools() {
  const agenda: Agenda<string> = Agenda.create<string>();
  const trace: EventTrace<string> = EventTrace.create<string>({ capacity: 4 });
  const resource: Resource<string> = Resource.create<string>({ capacity: 1, policy: "fifo" });
  const store: Store<string> = Store.create<string>({ capacity: 2 });
  const queue: ServiceQueue<string> = ServiceQueue.create<string>({ policy: "priority" });
  const signal: Signal<boolean> = Signal.create(false);
  return { agenda, trace, resource, store, queue, signal };
}

function studiesAndExecution() {
  const scenarios = studies.design({
    defaults: { visitorCount: 1 },
    axes: [{ name: "visitorCount", values: [1, 3] }],
  });
  const plan = studies.replicate(scenarios, [1, 2]);
  const result = studies.run({
    plan,
    stepCount: 2,
    create(parameters, seed) {
      const world = World.create({ random: Random.create({ seed }) });
      const state = { served: 0 };
      return { world, state, step() { state.served += parameters.visitorCount; } };
    },
    measure: (model) => ({ served: model.state.served }),
  });
  const summaries = studies.summarize(result, (outcome) => outcome.samples.at(-1)?.measurement.served);
  const mean: number | null | undefined = summaries[0]?.mean;
  const summary: Summary = stats.describe([1, 3], { sample: true });
  const inequality: number = stats.gini([1, 3]);
  const histogram: Histogram = stats.histogram([1, 3], { edges: [0, 2, 4] });
  const history: History = storage.history({ capacity: 2 });
  history.add({ tick: 0, values: { served: 0 } });
  const crossing: ThresholdCrossing | undefined = continuous.crossing({
    from: 0, to: 4, threshold: 2, duration: 1, direction: "rising",
  });
  const member = { served: 0 };
  const committed: void = twoPhase([member], {
    compute: (entry) => ({ served: entry.served + 1 }),
    commit: (entry, proposal) => { entry.served = proposal.served; },
  });
  return { mean, summary, inequality, histogram, history, crossing, committed };
}

void [worldAndAgents, activationSources, randomStream, graphQueries, spatialTools, eventTools, studiesAndExecution];
