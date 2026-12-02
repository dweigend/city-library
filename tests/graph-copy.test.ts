import { expect, test, describe } from "bun:test";
import { Agent, Graph, Random, World } from "city-library";
import { frameworkRecord } from "../library/world-composition/lifecycle.ts";

const participants = (node: object) => frameworkRecord(node)!.deletionParticipants.size;

test("source-order filters and all direction transforms preserve every selected labeled edge independently", () => {
  for (let fixture = 0; fixture < 24; fixture++) {
    const source = Graph.create<{ index: number }, { label: number; nested: number[] }>({ parallel: true, selfLoops: true, edgeState: { label: 0, nested: [1] } });
    const nodes = Array.from({ length: 5 }, (_, index) => source.nodes.add({ index }));
    let word = fixture + 1;
    for (let label = 0; label < 15; label++) {
      word = Math.imul(word, 1664525) + 1013904223 | 0;
      source.edges.add({ from: nodes[(word >>> 4) % 5]!, to: nodes[(word >>> 12) % 5]!, directed: Boolean(word & 1), key: `label${label}`, state: { label, nested: [label] } });
    }
    const selected = nodes.filter(node => (node.index + fixture) % 3 !== 0);
    const expected = [...source.edges].filter(edge => selected.includes(edge.from) && selected.includes(edge.to) && edge.label % 2 === 0);
    for (const direction of ["original", "reverse", "undirected"] as const) {
      const result = source.copy({ nodes: [...selected.toReversed(), ...selected], edges: [...expected.toReversed(), ...expected], direction });
      expect([...result.nodes]).toEqual(selected);
      expect(result.parallel).toBe(true); expect(result.selfLoops).toBe(true);
      const edges = [...result.edges];
      expect(edges.length).toBe(expected.length);
      for (let index = 0; index < edges.length; index++) {
        const copied = edges[index]!, original = expected[index]!;
        expect(copied).not.toBe(original); expect(copied.id).not.toBe(original.id);
        expect(copied.from).toBe(direction === "reverse" && original.directed ? original.to : original.from);
        expect(copied.to).toBe(direction === "reverse" && original.directed ? original.from : original.to);
        expect(copied.directed).toBe(direction === "undirected" ? false : original.directed);
        expect(copied.key).toBe(original.key); expect(copied.graph).toBe(result);
        expect(copied.label).toBe(original.label); expect(copied.nested).toEqual(original.nested);
        expect(copied.nested).not.toBe(original.nested); expect(copied.path).toBeUndefined();
      }
      result.delete(); expect([...source.edges].length).toBe(15);
    }
  }
});

test("undirected promotion retains opposite arcs and uses a fresh automatic-key owner", () => {
  const source = Graph.create<object, { label: string }>({ selfLoops: true, edgeState: { label: "default" } });
  const a = source.nodes.add({}), b = source.nodes.add({});
  source.edges.add({ from: a, to: b, directed: true, state: { label: "ab" } });
  source.edges.add({ from: b, to: a, directed: true, state: { label: "ba" } });
  source.edges.add({ from: a, to: a, state: { label: "loop" } });
  const copy = source.copy({ direction: "undirected" });
  expect(copy.parallel).toBe(true); expect(copy.selfLoops).toBe(true);
  expect([...copy.edges].map(edge => [edge.label, edge.key, edge.directed])).toEqual([["ab", "0", false], ["ba", "1", false], ["loop", "2", false]]);
  expect(copy.edges.add({ from: b, to: b }).key).toBe("3");
  const plain = source.copy({ edges: [[...source.edges][0]!] , direction: "undirected" });
  expect(plain.parallel).toBe(false); expect([...plain.edges][0]!.key).toBeUndefined();
  const keyed = Graph.create({ parallel: true }); keyed.nodes.add(a); keyed.nodes.add(b);
  keyed.edges.add({ from: a, to: b }).delete(); keyed.edges.add({ from: a, to: b, key: "9" });
  const fresh = keyed.copy();
  expect(fresh.edges.add({ from: a, to: b }).key).toBe("0");
  expect(keyed.edges.add({ from: a, to: b }).key).toBe("1");
});

test("state extraction preserves hidden data, null prototypes and framework backreferences without rebinding", () => {
  const state = Object.assign(Object.create(null), { alias: { value: 1 }, same: undefined as unknown, self: undefined as unknown });
  state.same = state.alias; state.self = state;
  const source = Graph.create<object, typeof state>({ edgeState: state });
  const a = source.nodes.add({}), b = source.nodes.add({}), c = source.nodes.add({});
  const ab = source.edges.add({ from: a, to: b }), bc = source.edges.add({ from: b, to: c });
  const shared = { nested: [2] };
  ab.alias = shared; ab.same = shared; bc.alias = shared; bc.same = shared;
  Object.defineProperty(ab, "hidden", { value: { value: 3 }, enumerable: false, configurable: true });
  const copied = source.copy(), [first, second] = [...copied.edges];
  expect(Object.getPrototypeOf(first!)).toBeNull();
  expect(first!.alias).toBe(first!.same); expect(second!.alias).toBe(second!.same);
  expect(first!.alias).not.toBe(second!.alias); expect(first!.alias).not.toBe(shared);
  expect(first!.self).toBe(ab); // An actual registered Edge reference stays canonical.
  expect(second!.self).toBe(bc);
  const hidden = Object.getOwnPropertyDescriptor(first!, "hidden")!;
  expect(hidden.enumerable).toBe(false); expect(hidden.value).toEqual({ value: 3 });
  expect(hidden.value).not.toBe(Object.getOwnPropertyDescriptor(ab, "hidden")!.value);
  const added = copied.edges.add({ from: a, to: c });
  expect(added.alias).toEqual({ value: 1 }); expect(added.alias).toBe(added.same); expect(added.self).toBe(added);
});

test("late clone failures create no target Agent participants; recovery registers exactly one owner", () => {
  const nodes = Array.from({ length: 3 }, (_, index) => Agent.create({ index }));
  const source = Graph.create<typeof nodes[number], { data: object }>({ edgeState: { data: {} } });
  nodes.forEach(node => source.nodes.add(node));
  const good = source.edges.add({ from: nodes[0]!, to: nodes[1]! });
  const bad = source.edges.add({ from: nodes[1]!, to: nodes[2]! });
  const before = nodes.map(participants), sentinel = { late: true };
  let during: number[] = [];
  bad.data = new Proxy({}, { ownKeys() { during = nodes.map(participants); throw sentinel; } });
  try { source.copy(); throw new Error("Missing reflection error"); }
  catch (error) { expect(error).toBe(sentinel); }
  expect(during).toEqual(before); expect(nodes.map(participants)).toEqual(before);
  expect([...source.edges]).toEqual([good, bad]);
  bad.data = {};
  const recovered = source.copy();
  expect(nodes.map(participants)).toEqual(before.map(count => count + 1));
  recovered.delete(); expect(nodes.map(participants)).toEqual(before);
  const next = source.copy(); nodes[1]!.delete();
  expect(source.edges.size).toBe(0); expect(next.edges.size).toBe(0);
  expect(participants(nodes[1]!)).toBe(0);
  next.delete(); source.delete();
  expect(nodes.map(participants)).toEqual([0, 0, 0]);
});

test("final liveness validation catches foreign deletion from a later reflection, including Map/Set and defaults", () => {
  for (const inDefaults of [false, true]) {
    const foreign = Agent.create({ value: 1 }), a = Agent.create(), b = Agent.create(), c = Agent.create();
    const nested = { map: new Map([[{ key: 1 }, new Set([foreign])]]) };
    const source = Graph.create<typeof a, { data: object }>({ edgeState: { data: inDefaults ? nested : {} } });
    [a, b, c].forEach(node => source.nodes.add(node));
    const first = source.edges.add({ from: a, to: b, state: { data: inDefaults ? {} : nested } });
    const last = source.edges.add({ from: b, to: c, state: { data: {} } });
    last.data = new Proxy({}, { ownKeys(target) { foreign.delete(); return Reflect.ownKeys(target); } });
    const before = [a, b, c].map(participants);
    expect(() => source.copy()).toThrow(TypeError);
    expect(foreign.alive).toBe(false); expect([a, b, c].map(participants)).toEqual(before);
    expect(first.alive).toBe(true); expect(last.alive).toBe(true);
    source.delete();
  }
  // The external edge is a node of the source graph. The copy guard must
  // reject its deletion before either graph changes.
  const outer = Graph.create(), x = outer.nodes.add({}), y = outer.nodes.add({});
  const external = outer.edges.add({ from: x, to: y });
  const source = Graph.create<object, { data: object }>({ edgeState: { data: {} } });
  source.nodes.add(external); const other = source.nodes.add({});
  source.edges.add({ from: external, to: other }).data = new Proxy({}, { ownKeys() { external.delete(); return []; } });
  expect(() => source.copy()).toThrow("Graph structure cannot change during collection iteration.");
  expect(external.alive).toBe(true);
  expect(source.nodes.size).toBe(2); expect(source.edges.size).toBe(1);
});

test("source reflection rejects structural reentrancy and Agent deletion, permits reads and independent owners", () => {
  const a = Agent.create(), b = Agent.create();
  const source = Graph.create<typeof a, { data: object }>({ edgeState: { data: {} } });
  source.nodes.add(a); source.nodes.add(b);
  const edge = source.edges.add({ from: a, to: b });
  const before = [a, b].map(participants);
  for (const mutate of [() => source.nodes.delete(a), () => edge.delete(), () => source.delete(), () => a.delete(), () => source.generate({ kind: "path", nodes: [] })]) {
    edge.data = new Proxy({}, { ownKeys() { mutate(); return []; } });
    expect(() => source.copy()).toThrow();
    expect([a, b].map(participants)).toEqual(before);
    expect(a.alive).toBe(true); expect(edge.alive).toBe(true); expect(source.edges.size).toBe(1);
  }
  edge.data = {};
  const independent = source.copy();
  edge.data = new Proxy({}, { ownKeys() {
    expect(source.distances({ from: a }).get(b)).toBe(1);
    expect(source.analyze({ measure: "degree" }).get(a)).toBe(1);
    independent.delete(); return [];
  } });
  const iterator = source.nodes[Symbol.iterator](); iterator.next();
  const copied = source.copy();
  copied.delete(); expect(source.hasNode(a)).toBe(true); expect(independent.nodes.size).toBe(0);
  iterator.return?.(); edge.data = {};
  source.edges.add({ from: a, to: b, directed: false }); // Guard released; duplicate remains a no-op.
  source.delete(); expect([a, b].map(participants)).toEqual([0, 0]);
});

test("array subclasses, strict own descriptors, complete validation and membership precede state reflection", () => {
  const source = Graph.create<object, { data: object }>({ edgeState: { data: {} } });
  const a = source.nodes.add({}), b = source.nodes.add({}), edge = source.edges.add({ from: a, to: b });
  class Selection<T> extends Array<T> {}
  expect([...source.copy({ nodes: new Selection(b, a, b), edges: new Selection(edge, edge) }).nodes]).toEqual([a, b]);
  let reads = 0;
  edge.data = new Proxy({}, { ownKeys() { reads++; return []; } });
  const accessor = Object.defineProperty([a], "0", { get() { reads++; return a; } });
  for (const options of [
    { nodes: [a], edges: [edge] }, { nodes: [{}] }, { edges: [{}] }, { nodes: accessor },
    { nodes: new Array(1) }, { nodes: Object.assign([a], { extra: true }) },
    { nodes: Object.assign([a], { [Symbol()]: 1 }) }, { direction: "no" }, { unknown: undefined },
    { get nodes() { reads++; return [a]; } },
  ]) expect(() => source.copy(options as never)).toThrow(TypeError);
  expect(reads).toBe(0);
  edge.data = {};
  Object.defineProperty(edge, "invalid", { get() { reads++; return 1; }, configurable: true });
  expect(() => source.copy()).toThrow(TypeError); expect(reads).toBe(0); Reflect.deleteProperty(edge, "invalid");
  expect(source.copy().edges.size).toBe(1);
});

test("shared Agent identities retain World positions, continuation and independent graph hooks", () => {
  const random = Random.create({ seed: 9 }), world = World.create({ x: 10, y: 10 }, { random });
  const a = world.add(Agent.create({ value: 1 }, { position: { x: 1, y: 2 } })), b = world.add(Agent.create({ value: 2 }));
  const source = Graph.create<typeof a>(); source.nodes.add(a); source.nodes.add(b); source.edges.add({ from: a, to: b });
  const state = random.state, before = [a, b].map(participants), copied = source.copy();
  expect([...copied.nodes]).toEqual([a, b]); expect([a, b].map(participants)).toEqual(before.map(count => count + 1));
  expect(a.world).toBe(world); expect(a.x).toBe(1); expect(a.y).toBe(2);
  expect(world.agents.length).toBe(2); expect(world.tick.value).toBe(0); expect(random.state).toEqual(state);
  copied.delete(); expect([a, b].map(participants)).toEqual(before);
});

test("a large generated edge batch copies through the owner without public add scans or generator limits", () => {
  const source = Graph.create<{ index: number }>({ parallel: true });
  const nodes = Array.from({ length: 30000 }, (_, index) => source.nodes.add({ index }));
  const edges = source.generate({ kind: "path", nodes, directed: true });
  const copied = source.copy({ direction: "reverse" }), current = [...copied.edges];
  expect(current.length).toBe(29999); expect([...copied.nodes]).toEqual(nodes);
  expect(current[0]!.from).toBe(nodes[1]!); expect(current.at(-1)!.to).toBe(nodes.at(-2)!);
  expect(current[0]!).not.toBe(edges[0]); expect(current[0]!.key).toBe("0");
  expect(copied.distances({ from: nodes.at(-1)! }).get(nodes[0]!)).toBe(29999);
  copied.delete(); expect(source.edges.size).toBe(29999);
});

describe("detached graph contracts", () => {
  test("closed options and state validation precede duplicate return without getters", () => {
    let calls = 0;
    expect(() => Graph.create({ get parallel() { calls += 1; return true; } })).toThrow();
    expect(calls).toBe(0);
    for (const edgeState of [null, undefined, [], new Date(), { id: "reserved" }, { tie: "reserved" }, { tieMode: "fixed" }]) {
      expect(() => Graph.create({ edgeState } as never)).toThrow();
    }
    const graph = Graph.create<object, { weight: number }>({ edgeState: { weight: 1 } });
    const a = graph.nodes.add({}); const b = graph.nodes.add({});
    const edge = graph.edges.add({ from: a, to: b });
    for (const options of [
      { from: a, to: b, state: { weight: NaN } },
      { from: a, to: b, state: { id: "reserved" } },
      { from: a, to: b, path: [] },
      { from: a, to: b, directed: 0 },
      { from: a, to: b, get state() { calls += 1; return { weight: 2 }; } },
    ]) expect(() => graph.edges.add(options as never)).toThrow();
    expect(calls).toBe(0);
    expect(graph.edges.size).toBe(1);
    expect(edge.weight).toBe(1);
  });

  test("edge state keeps cyclic aliases, independent defaults and framework identities", () => {
    const value: { nest: { value: number }; self?: unknown; alias?: unknown } = { nest: { value: 1 } };
    value.self = value; value.alias = value.nest;
    const graph = Graph.create<object, typeof value>({ edgeState: value });
    const a = graph.nodes.add({}); const b = graph.nodes.add({}); const c = graph.nodes.add({});
    const first = graph.edges.add({ from: a, to: b });
    const second = graph.edges.add({ from: b, to: c });
    // A copied state root becomes the Edge object, retaining its internal root cycles.
    expect(first.self).toBe(first);
    expect(first.alias).toBe(first.nest);
    expect(second.nest).not.toBe(first.nest);
    first.nest.value = 8;
    expect(value.nest.value).toBe(1);
    expect(second.nest.value).toBe(1);
    const holder = Agent.create({ graph, first });
    expect(holder.copy().graph).toBe(graph);
    first.delete();
    expect(() => holder.copy()).toThrow();
  });

  test("active collection guards reject both kinds of structural mutation and release", () => {
    const graph = Graph.create();
    const a = graph.nodes.add({}); const b = graph.nodes.add({});
    const edge = graph.edges.add({ from: a, to: b });
    const iterator = graph.nodes[Symbol.iterator]();
    expect(iterator.next().value).toBe(a);
    expect(graph.nodes.add(a)).toBe(a);
    expect(graph.edges.add({ from: b, to: a })).toBe(edge);
    expect(() => edge.delete()).toThrow();
    expect(() => graph.delete()).toThrow();
    expect(() => graph.nodes.delete(b)).toThrow();
    expect(edge.alive).toBe(true);
    iterator.return?.();
    edge.delete();
    expect(edge.alive).toBe(false);
    const edgeIterator = graph.edges[Symbol.iterator]();
    expect(edgeIterator.next().done).toBe(true);
    graph.nodes.delete(b);
    expect(graph.nodes.size).toBe(1);
    for (const _node of graph.nodes) break;
    graph.nodes.add({});
    expect(graph.nodes.size).toBe(2);
  });

  test("Agent deletion preflights every graph before World detach or cleanup", () => {
    const world = World.create();
    const agent = world.add(Agent.create({ name: "deleted" }));
    const other = world.add(Agent.create({ name: "survivor" }));
    const first = Graph.create();
    const second = Graph.create();
    for (const graph of [first, second]) {
      graph.nodes.add(agent);
      graph.nodes.add(other);
    }
    const original = first.edges.add({ from: agent, to: other });
    const blocked = second.edges.add({ from: agent, to: other });
    const retainedNode = first.nodes.add({ name: "retained" });
    const retained = first.edges.add({ from: other, to: retainedNode });

    const iterator = second.edges[Symbol.iterator]();
    expect(iterator.next().value).toBe(blocked);
    try {
      expect(() => agent.delete()).toThrow("Graph structure cannot change during collection iteration.");
      expect(agent.alive).toBe(true);
      expect(agent.world).toBe(world);
      expect(participants(agent)).toBe(2);
      expect([...first.edges]).toEqual([original, retained]);
      expect([...second.edges]).toEqual([blocked]);
    } finally {
      iterator.return?.();
    }

    original.delete();
    const replacement = first.edges.add({ from: agent, to: retainedNode });
    const downstream = Graph.create();
    downstream.nodes.add(replacement);
    downstream.nodes.add(other);
    const dependent = downstream.edges.add({ from: replacement, to: other });
    agent.delete();

    expect(agent.alive).toBe(false);
    expect(agent.world).toBeUndefined();
    expect([...world.agents]).toEqual([other]);
    expect(participants(agent)).toBe(0);
    expect(participants(replacement)).toBe(0);
    expect([original.alive, replacement.alive, dependent.alive, blocked.alive]).toEqual([false, false, false, false]);
    expect([...first.nodes]).toEqual([other, retainedNode]);
    expect([...first.edges]).toEqual([retained]);
    expect([...second.nodes]).toEqual([other]);
    expect([...second.edges]).toEqual([]);
    expect([...downstream.nodes]).toEqual([other]);
    expect([...downstream.edges]).toEqual([]);
  });

  test("node removal unregisters lifecycle participation and leaves other graphs alone", () => {
    const agent = Agent.create(); const other = Agent.create();
    const first = Graph.create(); const second = Graph.create();
    first.nodes.add(agent); first.nodes.add(other); second.nodes.add(agent);
    first.nodes.delete(agent);
    const iterator = first.nodes[Symbol.iterator](); iterator.next();
    agent.delete();
    expect(second.hasNode(agent)).toBe(false);
    iterator.return?.();
  });

  test("direction queries preserve insertion, loops once and frozen snapshots", () => {
    const graph = Graph.create({ parallel: true, selfLoops: true });
    const a = graph.nodes.add({}); const b = graph.nodes.add({}); const c = graph.nodes.add({});
    const inward = graph.edges.add({ from: b, to: a, directed: true });
    const outward = graph.edges.add({ from: a, to: c, directed: true });
    const loop = graph.edges.add({ from: a, to: a, directed: true });
    graph.edges.add({ from: b, to: a });
    expect(graph.neighbors(a)).toEqual([c, a, b]);
    expect(graph.neighbors(a, { direction: "in" })).toEqual([b, a]);
    expect(graph.edges.between(a, a, { direction: "all" })).toEqual([loop]);
    const snapshot = graph.edges.between(a, b, { direction: "all" });
    expect(Object.isFrozen(snapshot)).toBe(true);
    inward.delete();
    expect(snapshot).toHaveLength(2);
    expect(graph.edges.has(inward)).toBe(false);
    expect(graph.hasEdge({}, b)).toBe(false);
    expect(() => graph.neighbors({})).toThrow();
    expect(() => graph.neighbors(a, { direction: null } as never)).toThrow();
    expect(outward.alive).toBe(true);
  });

  test("incident queries and node deletion preserve mixed-edge order after reinsertion", () => {
    const graph = Graph.create<{ name: string }>({ parallel: true, selfLoops: true });
    const center = graph.nodes.add({ name: "center" });
    const first = graph.nodes.add({ name: "first" });
    const second = graph.nodes.add({ name: "second" });
    const inbound = graph.edges.add({ from: first, to: center, directed: true });
    const retained = graph.edges.add({ from: first, to: second });
    const outbound = graph.edges.add({ from: center, to: second, directed: true });
    const loop = graph.edges.add({ from: center, to: center, directed: true });
    const undirected = graph.edges.add({ from: first, to: center });
    const reverse = graph.edges.add({ from: center, to: first, directed: true });

    expect(graph.neighbors(center)).toEqual([second, center, first]);
    expect(graph.neighbors(center, { direction: "in" })).toEqual([first, center]);
    expect(graph.neighbors(center, { direction: "all" })).toEqual([first, second, center]);
    expect(graph.edges.between(center, first)).toEqual([undirected, reverse]);
    expect(graph.edges.between(center, first, { direction: "in" })).toEqual([inbound, undirected]);
    expect(graph.edges.between(first, center, { direction: "all" })).toEqual([inbound, undirected, reverse]);
    for (const direction of ["out", "in", "all"] as const) {
      expect(graph.edges.between(center, center, { direction })).toEqual([loop]);
    }
    expect(graph.hasEdge(center, center)).toBe(true);
    expect(graph.hasEdge(center, second)).toBe(true);
    expect(graph.hasEdge(second, center)).toBe(false);

    const oldNeighbors = graph.neighbors(center, { direction: "all" });
    const oldEdges = graph.edges.between(center, first, { direction: "all" });
    inbound.delete();
    const reinserted = graph.edges.add({ from: first, to: center, directed: true });
    expect(graph.edges.between(center, first, { direction: "all" })).toEqual([undirected, reverse, reinserted]);
    expect(graph.neighbors(center, { direction: "all" })).toEqual([second, center, first]);

    graph.nodes.delete(center);
    expect([...graph.nodes]).toEqual([first, second]);
    expect([...graph.edges]).toEqual([retained]);
    expect([outbound, loop, undirected, reverse, reinserted].every(edge => !edge.alive)).toBe(true);
    expect(graph.neighbors(first, { direction: "all" })).toEqual([second]);
    expect(graph.edges.between(first, center, { direction: "all" })).toEqual([]);
    expect(graph.hasEdge(first, center)).toBe(false);
    expect(Object.isFrozen(oldNeighbors)).toBe(true);
    expect(Object.isFrozen(oldEdges)).toBe(true);
    expect(oldNeighbors).toEqual([first, second, center]);
    expect(oldEdges).toEqual([inbound, undirected, reverse]);

    graph.nodes.add(center);
    expect(graph.neighbors(center)).toEqual([]);
    const restored = graph.edges.add({ from: center, to: first });
    expect([...graph.nodes]).toEqual([first, second, center]);
    expect([...graph.edges]).toEqual([retained, restored]);
    expect(graph.hasEdge(first, center)).toBe(true);
    expect(graph.hasEdge(center, first)).toBe(true);
  });

  test("parallel key allocation is monotonic and rejected insertions consume no key", () => {
    const graph = Graph.create({ parallel: true }); const a = graph.nodes.add({}); const b = graph.nodes.add({});
    graph.edges.add({ from: a, to: b, key: "0" });
    graph.edges.add({ from: a, to: b, key: "2" });
    expect(() => graph.edges.add({ from: a, to: b, state: { weight: Infinity } })).toThrow();
    const one = graph.edges.add({ from: a, to: b }); expect(one.key).toBe("1");
    one.delete();
    expect(graph.edges.add({ from: a, to: b }).key).toBe("3");
    graph.delete({ edgesOnly: true });
    expect(graph.edges.add({ from: a, to: b }).key).toBe("4");
  });
});
