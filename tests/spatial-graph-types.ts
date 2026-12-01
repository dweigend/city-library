import { Agent, Graph, Grid, World, topology, type Edge, type Field, Random, type Layout } from "city-library";

{
  const layout = topology.hex({ columnCount: 2, rowCount: 2 });
  const grid = Grid.create({ layout, state: { temperature: 12 } });
  const attached = World.create().add(grid);
  const field = attached.fields[0]!;
  const temperature: number = field.temperature;
  const ownerLayout = field.grid.layout;
  const regular = Grid.create({ x: 2, y: 2 }, { state: { temperature: 0 } });
  const regularField: Field<{ temperature: number }> = regular.fields[0]!;
  const ownerCellSize: number = regularField.grid.cellSize;
  const source = [Agent.create({ name: "typed" })];
  const named = grid.agentsAt(field, { source });
  const name: string | undefined = named[0]?.name;
  void [temperature, ownerLayout, ownerCellSize, name];

  // @ts-expect-error A layout Grid has no fabricated regular extent.
  grid.space;
  // @ts-expect-error A layout Grid has no uniform cell size.
  grid.cellSize;
  // @ts-expect-error Regular diffusion does not apply to arbitrary layouts.
  grid.diffuse("temperature");
  // @ts-expect-error Layout adjacency does not accept Moore/faces options.
  grid.neighbors(field, { neighborhood: "faces" });
  // @ts-expect-error Typed direct state survives World admission.
  attached.fields[0]!.temperature = "invalid";
  // @ts-expect-error Field.grid preserves the actual layout owner.
  field.grid.cellSize;
  // @ts-expect-error Regular Fields cannot be confused with layout Fields.
  grid.neighbors(regularField);
  // @ts-expect-error The additive overload requires explicit state.
  Grid.create({ layout });
}

{
  const random = Random.create({ seed: 7 });
  const layout: Layout = topology.quadrilaterals({ ringCount: 3, random });
  const revision: Layout = topology.relax({ layout, method: "square-target", iterationCount: 0 });
  const grid = Grid.create({ layout: revision, state: { population: 0 } });
  const population: number = grid.fields[0]!.population;
  void population;
  // @ts-expect-error Finite generation requires an explicit Random.
  topology.quadrilaterals({ ringCount: 3 });
  // @ts-expect-error The arbitrary-domain overload is deferred research.
  topology.quadrilaterals({ boundary: layout.polygon({ cell: 0 }), pointSpacing: 1, random });
  // @ts-expect-error Mutually exclusive finite and research options cannot be mixed.
  topology.quadrilaterals({ ringCount: 3, boundary: layout.polygon({ cell: 0 }), random });
  // @ts-expect-error Refinement and relaxation are separate operations.
  topology.quadrilaterals({ ringCount: 3, relaxationIterationCount: 8, random });
  // @ts-expect-error Lloyd needs a future Voronoi-site contract.
  topology.relax({ layout, method: "lloyd", iterationCount: 8 });
  // @ts-expect-error Square target never consumes caller randomness.
  topology.relax({ layout, method: "square-target", iterationCount: 8, random });
  // @ts-expect-error No unfrozen damping option is exposed.
  topology.relax({ layout, method: "square-target", iterationCount: 8, strength: 0.5 });
  // @ts-expect-error A layout Grid has no fabricated regular Space.
  grid.space;
  // @ts-expect-error A layout Grid has no uniform cell size.
  grid.cellSize;
  // @ts-expect-error Irregular diffusion requires a separate future contract.
  grid.diffuse("population");
  const mixedGeneration = { ringCount: 1, boundary: layout.polygon({ cell: 0 }), random };
  // @ts-expect-error Forbidden research keys also reject named-variable input.
  topology.quadrilaterals(mixedGeneration);
  const mixedRelaxation = { layout, method: "square-target" as const, iterationCount: 1, random };
  // @ts-expect-error Forbidden RNG is rejected beyond object-literal excess checks.
  topology.relax(mixedRelaxation);
  const mixedStrength = { layout, method: "square-target" as const, iterationCount: 1, strength: 0.5 };
  // @ts-expect-error An unsupported numerical control is not silently ignored.
  topology.relax(mixedStrength);
}

{
  const typed = Grid.create({ x: 2, y: 2 }, { state: { heat: 0 } });
  const world = World.create();
  const attached = world.add(typed);
  const heat: number = attached.fields[0]!.heat;
  const agent = Agent.create({ value: 1 });
  const batch = world.add([agent, typed]);
  world.delete(typed);
  void [heat, batch];
  // A loose shape is not a canonical admissible Grid.
  // @ts-expect-error Grid membership is nominal, not an arbitrary Space-bearing object.
  world.add({ space: typed.space });
  // @ts-expect-error Typed payload is retained through World.create.
  attached.fields[0]!.heat = "wrong";
}

{
  const graph = Graph.create<{ score: number }, { cost: number }>({ edgeState: { cost: 1 } });
  graph.analyze({ measure: "degree", direction: "in", normalized: true });
  graph.analyze({ measure: "closeness", cost: edge => edge.cost, disconnected: "reachable" });
  graph.analyze({ measure: "page-rank", weight: edge => edge.cost, damping: 0.85 });
  const unrelated = { measure: "degree", damping: 0.9 } as const;
  // @ts-expect-error Damping belongs to PageRank, even on a named options object.
  graph.analyze(unrelated);
  // @ts-expect-error Shortest paths accept costs, while PageRank accepts weights.
  graph.analyze({ measure: "page-rank", cost: () => 1 });
  // @ts-expect-error Degree does not solve an iterative eigenvector.
  graph.analyze({ measure: "degree", maxIterationCount: 2 });
}

{
  const a = Agent.create({ signal: 1 });
  const b = Agent.create({ signal: 2 });
  const graph = Graph.create<typeof a, { weight: number }>({ edgeState: { weight: 1 } });
  graph.nodes.add(a); graph.nodes.add(b);
  const edge: Edge<typeof a, { weight: number }> = graph.edges.add({ from: a, to: b });
  edge.weight = 3;
  edge.from.signal = 4;
  // @ts-expect-error endpoints are immutable
  edge.from = b;
  // @ts-expect-error identity is immutable
  edge.id = "other";
  // @ts-expect-error collections are immutable
  graph.nodes = new Set();
  // @ts-expect-error incorrect edge model property
  graph.edges.add({ from: a, to: b, state: { weight: "wrong" } });
  // @ts-expect-error a custom edge type requires defaults
  Graph.create<typeof a, { weight: number }>();
  // @ts-expect-error spatial paths are not delivered
  graph.edges.add({ from: a, to: b, path: [] });
}
