import assert from "node:assert/strict";
import { model as office } from "../../models/des-civic-office/model.ts";
import { officeScene } from "../../models/des-civic-office/scene.ts";
import { model as pageRank } from "../../models/pagerank/model.ts";
import { createSession, type SessionState } from "../../ui/svelte/session.ts";
import { scientificPalette } from "../../ui/index.ts";
import { validateCanvasData } from "../../ui/views/spatial-data.ts";

const civic = office.create();
const waiting = civic.read();
const initial = officeScene(waiting);
validateCanvasData(initial);
assert.deepEqual(civic.read(), waiting);
assert.equal(initial.agents.filter(agent => agent.color === scientificPalette.waiting).length, 2);

civic.advance(6);
const completed = officeScene(civic.read());
validateCanvasData(completed);
assert.equal(completed.agents.filter(agent => agent.color === scientificPalette.completed).length, 3);
assert.equal(initial.agents.filter(agent => agent.color === scientificPalette.waiting).length, 2);

const session = createSession(pageRank, {
  views: [{
    type: "network", label: "Pages and edges",
    nodes: state => state.pages.map(page => ({ id: String(page.id), label: String(page.id) })),
    edges: state => state.edges.map(edge => ({ id: edge.id, from: String(edge.from), to: String(edge.to) })),
  }],
});
let state!: SessionState;
const unsubscribe = session.subscribe(value => { state = value; });
try {
  session.initialize();
  const view = session.views[0];
  assert.equal(view?.type, "network");
  const nodes = view.nodes(state.observation);
  const edges = view.edges(state.observation);
  const ids = new Set(nodes.map(node => node.id));
  assert.ok(ids.size > 1 && edges.length > 0);
  assert.equal(ids.size, nodes.length);
  assert.ok(edges.every(edge => ids.has(edge.from) && ids.has(edge.to)));
  session.step(1);
  assert.deepEqual(view.edges(state.observation), edges);
} finally {
  session.dispose();
  unsubscribe();
}
