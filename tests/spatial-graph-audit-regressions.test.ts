import { expect, test } from "bun:test";
import { Agent, Graph, Grid, World, geometry, topology, type PlanarPolygon, type PlanarXY } from "city-library";
import { roundedRatio } from "../library/polygon-layout/binary64.ts";

function polygon(vertices: readonly PlanarXY[]): PlanarPolygon {
  return { type: "Polygon", coordinates: [[...vertices, vertices[0]!]] };
}

test("Wrapped normalization compares remainders against the exact half of a subnormal extent", () => {
  const unit = Number.MIN_VALUE;
  const smallestSpace = { x: unit, y: 1, boundary: "wrap" } as const;
  expect(geometry.normalize({ x: 0, y: 0 }, { space: smallestSpace })).toEqual({ x: 0, y: 0 });
  const oddSpace = { ...smallestSpace, x: 5 * unit };
  expect(geometry.normalize({ x: 2 * unit, y: 0 }, { space: oddSpace })).toEqual({ x: 2 * unit, y: 0 });
  expect(geometry.normalize({ x: 3 * unit, y: 0 }, { space: oddSpace })).toEqual({ x: -2 * unit, y: 0 });
});

test("GRAPH-02 / CORE-04: edge deletion removes transitive memberships and incident edges", () => {
  for (const root of ["edge", "agent", "node", "graph"] as const) {
    const first = Graph.create();
    const second = Graph.create();
    const third = Graph.create();
    const agent = Agent.create();
    first.nodes.add(agent);
    const target = first.nodes.add({});
    const edge = first.edges.add({ from: agent, to: target });
    const dependent = second.edges.add({ from: second.nodes.add(edge), to: second.nodes.add({}) });
    const last = third.edges.add({ from: third.nodes.add(edge), to: third.nodes.add(dependent) });

    if (root === "edge") edge.delete();
    if (root === "agent") agent.delete();
    if (root === "node") first.nodes.delete(agent);
    if (root === "graph") first.delete({ edgesOnly: true });

    expect([edge.alive, dependent.alive, last.alive]).toEqual([false, false, false]);
    expect(second.hasNode(edge)).toBe(false);
    expect(third.hasNode(edge)).toBe(false);
    expect(third.hasNode(dependent)).toBe(false);
    expect(second.copy().nodes.size).toBe(1);
    expect(third.copy().edges.size).toBe(0);
    expect(agent.alive).toBe(root !== "agent");
  }
});

test("GRAPH-02 / CORE-04: a downstream reader blocks every mutation in a deletion cascade", () => {
  const world = World.create();
  const agent = world.add(Agent.create());
  const first = Graph.create({ parallel: true });
  const unrelated = first.edges.add({ from: first.nodes.add({}), to: first.nodes.add({}) });
  const edge = first.edges.add({ from: first.nodes.add(agent), to: first.nodes.add({}) });
  const second = Graph.create();
  const dependent = second.edges.add({ from: second.nodes.add(edge), to: second.nodes.add({}) });
  const third = Graph.create();
  third.nodes.add(dependent);
  const reader = third.nodes[Symbol.iterator]();
  expect(reader.next().value).toBe(dependent);
  try {
    expect(() => agent.delete()).toThrow();
    expect(() => edge.delete()).toThrow();
    expect(() => first.nodes.delete(agent)).toThrow();
    expect(() => first.delete()).toThrow();
    expect(agent.world).toBe(world);
    expect(agent.alive).toBe(true);
    expect([unrelated.alive, edge.alive, dependent.alive]).toEqual([true, true, true]);
    expect([...first.edges]).toEqual([unrelated, edge]);
    expect(first.hasNode(agent)).toBe(true);
    expect(second.hasNode(edge)).toBe(true);
    expect(third.hasNode(dependent)).toBe(true);
  } finally {
    reader.return?.();
  }
  agent.delete();
  expect(unrelated.alive).toBe(true);
  expect(edge.alive).toBe(false);
  expect(dependent.alive).toBe(false);
  expect(third.nodes.size).toBe(0);
});

test("GRAPH-01: options and state reflection cannot remove endpoints or consume keys", () => {
  const graph = Graph.create({ parallel: true, edgeState: { value: 0 } });
  const from = Agent.create();
  const to = Agent.create();
  graph.nodes.add(from);
  graph.nodes.add(to);
  const state = new Proxy({ value: 1 }, {
    ownKeys(value) {
      from.delete();
      return Reflect.ownKeys(value);
    },
  });
  const options = new Proxy({ from, to }, {
    ownKeys(value) {
      graph.nodes.delete(to);
      return Reflect.ownKeys(value);
    },
  });
  expect(() => graph.edges.add({ from, to, state })).toThrow();
  expect(() => graph.edges.add(options)).toThrow();
  expect(from.alive).toBe(true);
  expect([...graph.nodes]).toEqual([from, to]);
  expect(graph.edges.size).toBe(0);
  expect(graph.edges.add({ from, to }).key).toBe("0");
});

test("GRID-01: distant finite positions do not interrupt movement or batch admission", () => {
  const world = World.create();
  const layout = topology.square({ columnCount: 1, rowCount: 1 });
  const layoutGrid = world.add(Grid.create({ layout, state: {} }));
  const regularGrid = world.add(Grid.create({ x: 2, y: 2 }));
  const layoutField = layoutGrid.fields[0]!;
  const regularField = regularGrid.fieldAt(layoutField)!;
  const agent = world.add(Agent.create({}, { position: layoutField }));
  expect(layoutGrid.agentsAt(layoutField)).toEqual([agent]);
  expect(regularGrid.agentsAt(regularField)).toEqual([agent]);

  const distant = { x: Number.MAX_VALUE, y: 0.5 };
  agent.move({ to: distant });
  expect(agent.x).toBe(distant.x);
  expect(layoutGrid.agentsAt(layoutField)).toEqual([]);
  expect(regularGrid.agentsAt(regularField)).toEqual([]);
  expect(layoutGrid.agentsAt(layoutField, { source: [agent] })).toEqual([]);
  expect(() => layout.cellAt({ position: distant })).toThrow(RangeError);
  expect(() => layoutGrid.fieldAt(distant)).toThrow(RangeError);

  const outside = Agent.create({}, { position: distant });
  const inside = Agent.create({}, { position: layoutField });
  world.add([outside, inside]);
  expect([...world.agents]).toEqual([agent, outside, inside]);
  expect(layoutGrid.agentsAt(layoutField)).toEqual([inside]);
  agent.move({ to: layoutField });
  expect(layoutGrid.agentsAt(layoutField)).toEqual([agent, inside]);
  expect(regularGrid.agentsAt(regularField)).toEqual([agent, inside]);
});

test("SPATIAL-01: layouts reject enclosed overlap even when every inner vertex is shared", () => {
  const inner: PlanarXY[] = [[-2, 0], [1, -1], [1, 1]];
  const outer: PlanarXY[] = [[-2, 0], [-1, -1], [1, -1], [2, 0], [1, 1], [-1, 1]];
  for (const first of [polygon(inner), polygon([...inner].reverse())]) {
    for (const second of [polygon(outer), polygon([...outer].reverse())]) {
      expect(() => topology.fromPolygons({ polygons: [first, second] })).toThrow(RangeError);
      expect(() => topology.fromPolygons({ polygons: [second, first] })).toThrow(RangeError);
    }
  }
});

test("SPATIAL-02: thin polygon area and merge winding use the original coordinates", () => {
  const delta = Number.EPSILON;
  const vertices: PlanarXY[] = [[0, 0], [1.25 + delta, 1.25], [1.25 + 2 * delta, 1.25 + delta]];
  const expectedArea = delta ** 2 / 2;
  for (const ring of [vertices, [...vertices].reverse()]) {
    const shape = polygon(ring);
    expect(geometry.area({ shape })).toBe(expectedArea);
    const merged = geometry.merge({ shapes: [shape] });
    expect(merged.status).toBe("ok");
    if (merged.status === "ok") {
      expect(geometry.area({ shape: merged.shape })).toBe(expectedArea);
      const start = vertices.indexOf(ring[0]!);
      const counterclockwise = [...vertices.slice(start), ...vertices.slice(0, start)];
      expect(merged.shape.coordinates[0]).toEqual(polygon(counterclockwise).coordinates[0]);
    }
  }
});

test("SPATIAL-03: a cut through a tiny square is independent of the anchor along its line", () => {
  const size = 1e-12;
  const shape = polygon([[-size, -size], [size, -size], [size, size], [-size, size]]);
  const direction = { x: 1, y: 1 };
  const centered = geometry.split({ shape, point: { x: 0, y: 0 }, direction });
  const distant = geometry.split({ shape, point: { x: -1e6, y: -1e6 }, direction });
  expect(centered.status).toBe("ok");
  expect(distant).toEqual(centered);
  expect(distant.parts.map(part => geometry.area({ shape: part }))).toEqual([2 * size ** 2, 2 * size ** 2]);
});

test("SPATIAL-04: wrapped distances and geometric edges preserve low coordinate bits", () => {
  const near = { x: 1, y: 0 };
  const far = { x: 2 ** 54, y: 0 };
  const space = { x: 4, y: 4, boundary: { x: "wrap" } } as const;
  expect(geometry.distance(near, far, { space })).toBe(1);
  expect(geometry.distance(far, near, { space })).toBe(1);

  const graph = Graph.create<typeof near>();
  const nodes = [graph.nodes.add(near), graph.nodes.add(far)];
  expect(graph.generate({ kind: "geometric", nodes, radius: 0.5, space, position: node => node })).toEqual([]);
  expect(graph.generate({ kind: "geometric", nodes, radius: 1, space, position: node => node })).toHaveLength(1);
});

test("Binary64 ratio rounding canonicalizes negative underflow to positive zero", () => {
  expect(Object.is(roundedRatio(-1n, 1n << 2000n), 0)).toBe(true);
});

test("Agent neighbors use half the vision angle on either side of the heading", () => {
  const observer = Agent.create({}, { orientation: { heading: 0 } });
  const inside = Agent.create({}, { position: { x: 1, y: 2 } });
  const outside = Agent.create({}, { position: { x: -2, y: 1 } });
  expect(observer.neighbors({ source: [inside, outside], radius: 3, angle: 90 })).toEqual([inside]);
});

test("Agent direction to a 3D target preserves the sign of pitch", () => {
  const agent = Agent.create({}, { position: { x: 0, y: 0, z: 0 } });
  expect(agent.directionTo({ x: 0, y: 1, z: -1 })?.pitch).toBe(-45);
  expect(agent.directionTo({ x: 0, y: 1, z: 1 })?.pitch).toBe(45);
});

test("GRID-02: a negative position next to an interior boundary stays in the left cell", () => {
  const world = World.create();
  const grid = world.add(Grid.create({ x: 2, y: 2 }));
  const point = { x: -Number.EPSILON / 8, y: 0.5 };
  const left = grid.fieldAt({ x: -0.5, y: 0.5 })!;
  expect(grid.fieldAt(point)).toBe(left);
  expect(grid.fieldAt({ x: 0, y: 0.5 })?.x).toBe(0.5);
  const agent = world.add(Agent.create({}, { position: point }));
  expect(grid.agentsAt(left)).toEqual([agent]);
  expect(grid.agentsAt(left, { source: [agent] })).toEqual([agent]);
});

test("GRID-03: diffusion keeps subnormal mass when every slot returns to the source", () => {
  for (const boundary of ["hard", "wrap"] as const) {
    const grid = Grid.create({ x: 1, y: 1, boundary }, { state: { mass: Number.MIN_VALUE } });
    for (const rate of [0.5, 1]) {
      grid.diffuse("mass", { rate });
      expect(grid.fields[0]!.mass).toBe(Number.MIN_VALUE);
    }
  }
});

test("GRID-04: layout Fields use the centroid of even very small cells", () => {
  const cellSize = 1e-110;
  const layout = topology.square({ columnCount: 1, rowCount: 1, cellSize });
  const grid = Grid.create({ layout, state: {} });
  expect(grid.fields[0]!.x).toBe(cellSize / 2);
  expect(grid.fields[0]!.y).toBe(cellSize / 2);
});

test("GRAPH-03: analysis options are checked against the selected measure", () => {
  const graph = Graph.create({ edgeState: { length: 1 } });
  const from = graph.nodes.add({});
  const to = graph.nodes.add({});
  graph.edges.add({ from, to });
  expect(graph.analyze({ measure: "degree", direction: "all", weight: edge => edge.length }).get(from)).toBe(1);
  expect(graph.analyze({ measure: "closeness", direction: "out", cost: edge => edge.length }).get(from)).toBe(1);
  // @ts-expect-error Closeness requires a path direction.
  expect(() => graph.analyze({ measure: "closeness", direction: "all" })).toThrow(TypeError);
  const degreeWithCost = { measure: "degree" as const, cost: () => 1 };
  // @ts-expect-error Degree accepts weights, and rejects costs even through a variable.
  expect(() => graph.analyze(degreeWithCost)).toThrow(TypeError);
});
