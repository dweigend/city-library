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
