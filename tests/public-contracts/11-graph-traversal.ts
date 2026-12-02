import assert from "node:assert/strict";
import { Graph } from "city-library";

// api-89 and api-90: inspect how a service disruption can spread from a transfer stop.
const network = Graph.create<{ name: string }>({ parallel: true, selfLoops: true });
const depot = network.nodes.add({ name: "Depot" });
const transfer = network.nodes.add({ name: "Transfer" });
const library = network.nodes.add({ name: "Library" });
const school = network.nodes.add({ name: "School" });
const terminal = network.nodes.add({ name: "Terminal" });
const isolated = network.nodes.add({ name: "Isolated" });

const firstService = network.edges.add({ from: transfer, to: library, directed: true });
network.edges.add({ from: transfer, to: library, directed: true });
const schoolService = network.edges.add({ from: transfer, to: school, directed: true });
const detour = network.edges.add({ from: library, to: school, directed: true });
const terminalService = network.edges.add({ from: library, to: terminal });
network.edges.add({ from: depot, to: transfer, directed: true });
network.edges.add({ from: transfer, to: transfer, directed: true });

const breadth = network.traverse({ from: transfer });
assert.deepEqual(breadth, [
  { node: transfer, depth: 0 },
  { node: library, parent: transfer, edge: firstService, depth: 1 },
  { node: school, parent: transfer, edge: schoolService, depth: 1 },
  { node: terminal, parent: library, edge: terminalService, depth: 2 },
]);
assert.strictEqual(breadth[1]?.node, library);
assert.strictEqual(breadth[1]?.edge, firstService);
assert.deepEqual(network.traverse({ from: transfer, order: "depth", direction: "out" }), [
  { node: transfer, depth: 0 },
  { node: library, parent: transfer, edge: firstService, depth: 1 },
  { node: school, parent: library, edge: detour, depth: 2 },
  { node: terminal, parent: library, edge: terminalService, depth: 2 },
]);
assert.deepEqual(network.reachable({ from: transfer }), [library, school, terminal]);
assert.deepEqual(network.reachable({ from: transfer, direction: "in" }), [depot]);
assert.deepEqual(network.reachable({ from: transfer, direction: "all", depth: 1 }), [library, school, depot]);
assert.deepEqual(network.traverse({ from: transfer, order: "depth", depth: 1 }), breadth.slice(0, 3));
assert.deepEqual(network.traverse({ from: transfer, depth: 0 }), [{ node: transfer, depth: 0 }]);
assert.deepEqual(network.reachable({ from: isolated }), []);
assert.deepEqual(network.reachable({ from: transfer, depth: 0 }), []);
assert.throws(() => network.reachable({ from: { name: "Transfer" } }), TypeError);
assert.throws(() => network.traverse({ from: transfer, depth: -1 }), TypeError);
