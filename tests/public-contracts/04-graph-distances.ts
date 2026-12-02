import assert from "node:assert/strict";
import { Graph } from "city-library";

const graph = Graph.create<{ name: string }, { cost: number }>({ parallel: true, edgeState: { cost: 1 } });
const start = graph.nodes.add({ name: "Start" });
const transfer = graph.nodes.add({ name: "Transfer" });
const destination = graph.nodes.add({ name: "Destination" });
graph.edges.add({ from: start, to: transfer, directed: true, state: { cost: 3 } });
const shortcut = graph.edges.add({ from: start, to: transfer, directed: true, state: { cost: 0 } });
graph.edges.add({ from: transfer, to: destination, directed: true, state: { cost: 2 } });
graph.edges.add({ from: start, to: destination, directed: true, state: { cost: 5 } });

assert.equal(graph.distances({ from: start }).get(destination), 1);
const weighted = graph.distances({ from: start, cost: edge => edge.cost });
assert.equal(weighted.get(destination), 2);
assert.deepEqual([...graph.distances({ from: destination })], [[destination, 0]]);
shortcut.cost = 4;
assert.equal(graph.distances({ from: start, cost: edge => edge.cost }).get(destination), 5);
assert.equal(weighted.get(destination), 2);

// Retain fractional bits through every relaxation and round ties to even only in the result.
const precise = Graph.create<{ index: number }, { cost: number }>({ edgeState: { cost: 1 } });
const stops = Array.from({ length: 5 }, (_, index) => precise.nodes.add({ index }));
for (const [index, cost] of [2 ** 53, 1, 1, 1].entries()) {
  precise.edges.add({ from: stops[index]!, to: stops[index + 1]!, directed: true, state: { cost } });
}
for (const algorithm of ["dijkstra", "bellman-ford"] as const) {
  const distances = precise.distances({ from: stops[0]!, cost: edge => edge.cost, algorithm });
  assert.deepEqual(stops.map(stop => distances.get(stop)), [0, 2 ** 53, 2 ** 53, 2 ** 53 + 2, 2 ** 53 + 4]);
}
