import assert from "node:assert/strict";
import { Graph } from "city-library";

const routes = Graph.create<{ name: string }, { cost: number }>({ edgeState: { cost: 1 } });
const depot = routes.nodes.add({ name: "Depot" });
const library = routes.nodes.add({ name: "Library" });
const park = routes.nodes.add({ name: "Park" });
const island = routes.nodes.add({ name: "Island" });
const edges = routes.generate({ kind: "path", nodes: [depot, library, park] });
assert.deepEqual(edges.map(edge => [edge.from, edge.to]), [[depot, library], [library, park]]);
assert.strictEqual(routes.neighbors(depot)[0], library);
assert.deepEqual(routes.components(), [[depot, library, park], [island]]);
assert.deepEqual([...routes.analyze({ measure: "closeness" }).values()], [2 / 3, 1, 2 / 3, 0]);
assert.deepEqual([...routes.analyze({ measure: "betweenness" }).values()], [0, 1, 0, 0]);
assert.throws(() => routes.analyze({ measure: "closeness", direction: "all" as never }), TypeError);

const scores = routes.analyze({ measure: "page-rank", damping: 0.5, tolerance: 1e-12 });
for (const [site, expected] of [[depot, 5 / 21], [library, 8 / 21], [park, 5 / 21], [island, 1 / 7]] as const) {
  assert.ok(Math.abs(scores.get(site)! - expected) < 1e-10);
}

const detour = routes.copy();
assert.strictEqual([...detour.nodes][1], library);
const copiedEdge = [...detour.edges][0]!;
assert.notStrictEqual(copiedEdge, edges[0]);
assert.strictEqual(copiedEdge.graph, detour);
copiedEdge.cost = 9;
assert.equal(edges[0]!.cost, 1);
detour.nodes.delete(library);
assert.equal(copiedEdge.alive, false);
assert.equal(edges[0]!.alive, true);
