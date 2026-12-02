import { expect, test } from "bun:test";
import { Agent, Graph, Random, World } from "city-library";

test("traversal rejects invalid options and nonmembers without invoking getters", () => {
  const graph = Graph.create();
  const from = graph.nodes.add({});
  const deleted = Agent.create({});
  graph.nodes.add(deleted);
  deleted.delete();
  let invoked = false;
  const accessor = Object.defineProperty({ from }, "depth", {
    get() { invoked = true; return 0; },
  });
  const invalid = [
    undefined, null, [], {}, { from: {} }, { from: deleted }, accessor,
    { from, extra: true }, { from, [Symbol()]: true }, { from, direction: "both" },
    ...[-1, 0.5, NaN, Infinity, "1", null].map(depth => ({ from, depth })),
  ];
  for (const options of invalid) {
    expect(() => graph.traverse(options as never)).toThrow(TypeError);
    expect(() => graph.reachable(options as never)).toThrow(TypeError);
  }
  expect(() => graph.traverse({ from, order: "dfs" } as never)).toThrow(TypeError);
  expect(() => graph.traverse({ from, order: null } as never)).toThrow(TypeError);
  expect(() => graph.reachable({ from, order: "breadth" } as never)).toThrow(TypeError);
  expect(invoked).toBe(false);
  expect(graph.traverse(Object.assign(Object.create(null), { from }))).toEqual([{ node: from, depth: 0 }]);
});

test("mixed direction traversal preserves incident edge order and frozen discoveries without drawing", () => {
  const random = Random.create({ seed: 33 });
  const world = World.create({ random });
  const graph = world.add(Graph.create({ parallel: true, selfLoops: true }));
  const origin = graph.nodes.add(world.add(Agent.create({})));
  const outgoing = graph.nodes.add(world.add(Agent.create({})));
  const incoming = graph.nodes.add(world.add(Agent.create({})));
  const undirected = graph.nodes.add(world.add(Agent.create({})));
  const first = graph.edges.add({ from: incoming, to: origin, directed: true, key: "last-alphabetically" });
  graph.edges.add({ from: incoming, to: origin, directed: true, key: "first-alphabetically" });
  graph.edges.add({ from: origin, to: origin });
  graph.edges.add({ from: undirected, to: origin });
  graph.edges.add({ from: origin, to: outgoing, directed: true });
  graph.edges.add({ from: outgoing, to: incoming, directed: true });

  const before = random.state;
  const records = graph.traverse({ from: origin, direction: "all", depth: 1 });
  expect(records.map(record => record.node)).toEqual([origin, incoming, undirected, outgoing]);
  expect(records[1]?.edge).toBe(first);
  expect(records[1]?.parent).toBe(origin);
  expect(Object.keys(records[0]!)).toEqual(["node", "depth"]);
  expect(records.every(Object.isFrozen)).toBe(true);
  expect(Object.isFrozen(records)).toBe(true);
  const empty = graph.reachable({ from: origin, depth: 0 });
  expect(empty).toEqual([]);
  expect(Object.isFrozen(empty)).toBe(true);
  const ancestors = graph.reachable({ from: origin, direction: "in" });
  expect(ancestors).toEqual([incoming, undirected, outgoing]);
  expect(Object.isFrozen(ancestors)).toBe(true);
  expect(graph.reachable({ from: origin })).toEqual([undirected, outgoing, incoming]);
  expect(random.state).toEqual(before);
  expect(world.tick.value).toBe(0);
  expect(graph.nodes.size).toBe(4);
  expect(graph.edges.size).toBe(6);
  first.delete();
  expect(graph.traverse({ from: origin, direction: "all" })[1]?.edge).not.toBe(first);
  expect(records[1]?.edge).toBe(first);
});

test("finite-depth DFS reaches nodes beyond a first discovery at the limit", () => {
  const graph = Graph.create();
  const r = graph.nodes.add({ name: "r" });
  const a = graph.nodes.add({ name: "a" });
  const b = graph.nodes.add({ name: "b" });
  const c = graph.nodes.add({ name: "c" });
  graph.edges.add({ from: r, to: a, directed: true });
  graph.edges.add({ from: r, to: b, directed: true });
  const detour = graph.edges.add({ from: a, to: b, directed: true });
  const onward = graph.edges.add({ from: b, to: c, directed: true });

  const records = graph.traverse({ from: r, order: "depth", depth: 2 });
  const nodes = records.map(record => record.node);
  expect(nodes).toEqual([r, a, b, c]);
  expect(new Set(nodes)).toEqual(new Set(graph.traverse({ from: r, depth: 2 }).map(record => record.node)));
  expect(records[2]).toMatchObject({ node: b, parent: a, depth: 2 });
  expect(records[2]?.edge).toBe(detour);
  expect(records[3]).toMatchObject({ node: c, parent: b, depth: 2 });
  expect(records[3]?.edge).toBe(onward);
});

test("finite-depth DFS propagates shorter depths through multiple visited nodes", () => {
  const graph = Graph.create();
  const r = graph.nodes.add({ name: "r" });
  const a = graph.nodes.add({ name: "a" });
  const b = graph.nodes.add({ name: "b" });
  const c = graph.nodes.add({ name: "c" });
  const d = graph.nodes.add({ name: "d" });
  graph.edges.add({ from: r, to: a, directed: true });
  graph.edges.add({ from: r, to: b, directed: true });
  graph.edges.add({ from: a, to: b, directed: true });
  graph.edges.add({ from: b, to: c, directed: true });
  graph.edges.add({ from: c, to: d, directed: true });

  const records = graph.traverse({ from: r, order: "depth", depth: 3 });
  expect(records.map(record => record.node)).toEqual([r, a, b, c, d]);
});

test("finite-depth DFS skips cycles and loops and discovers through the first parallel edge", () => {
  const graph = Graph.create({ parallel: true, selfLoops: true });
  const r = graph.nodes.add({ name: "r" });
  const a = graph.nodes.add({ name: "a" });
  const b = graph.nodes.add({ name: "b" });
  graph.edges.add({ from: r, to: r, directed: true });
  const first = graph.edges.add({ from: r, to: a, directed: true });
  graph.edges.add({ from: r, to: a, directed: true });
  graph.edges.add({ from: a, to: r, directed: true });
  graph.edges.add({ from: a, to: b, directed: true });
  graph.edges.add({ from: b, to: a, directed: true });

  const records = graph.traverse({ from: r, order: "depth", depth: 10 });
  expect(records.map(record => record.node)).toEqual([r, a, b]);
  expect(records[1]?.edge).toBe(first);
});
