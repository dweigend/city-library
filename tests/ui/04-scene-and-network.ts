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

const field = { id: "1", x: 0, y: 0, color: "#fff" };
const agent = { id: field.id, x: 0, y: 0 };
const selectionModel = {
  title: "Selection fixture",
  inputs: {},
  create() {
    let agents = [agent];
    let actionCount = 0;
    return {
      read: () => ({ agents: agents.map(agent => ({ ...agent })), field: { ...field }, actionCount }),
      advance: () => { agents = []; },
      recordAction: () => { actionCount += 1; },
    };
  },
};
type SelectionObservation = ReturnType<ReturnType<typeof selectionModel.create>["read"]>;
const projectAgent = (item: typeof agent) => ({ ...item, id: `agent:${item.id}` });
const resolveSelection = (observation: SelectionObservation, selected: string | null) => {
  if (selected === `cell:${observation.field.id}`) return { kind: "field", id: observation.field.id };
  const agent = observation.agents.find(item => `agent:${item.id}` === selected);
  return agent ? { kind: "agent", id: agent.id } : undefined;
};

const selectionSession = createSession(selectionModel, {
  views: [
    { type: "spatial", label: "Scene", data: observation => ({
      width: 1, height: 1,
      agents: observation.agents.map(projectAgent),
      cells: [{ ...observation.field, id: `cell:${observation.field.id}` }],
    }) },
    { type: "network", label: "Network", nodes: observation => observation.agents.map(projectAgent), edges: () => [] },
    { type: "inspector", label: "Selected", value: resolveSelection },
  ],
  actions: [{
    label: "Record selection",
    enabled: (observation, selected) => resolveSelection(observation, selected) !== undefined,
    run: model => model.recordAction(),
  }],
  monitors: [{ label: "Recorded selections", value: observation => observation.actionCount }],
});
const unsubscribeSelection = selectionSession.subscribe(value => { state = value; });
try {
  selectionSession.initialize();
  const [spatial, network, inspector] = selectionSession.views;
  assert.equal(spatial?.type, "spatial");
  assert.equal(network?.type, "network");
  assert.equal(inspector?.type, "inspector");
  const data = spatial.data(state.observation);
  validateCanvasData(data);
  const agentId = data.agents[0]!.id;
  const fieldId = data.cells![0]!.id;
  assert.notEqual(agentId, fieldId);
  assert.equal(network.nodes(state.observation)[0]!.id, agentId);
  selectionSession.select(fieldId);
  assert.deepEqual(inspector.value(state.observation, state.selected), { kind: "field", id: field.id });
  selectionSession.select(agentId);
  assert.deepEqual(inspector.value(state.observation, state.selected), { kind: "agent", id: agent.id });
  selectionSession.action(0);
  assert.equal(state.monitors[0]?.value, 1);
  selectionSession.step(1);
  assert.equal(inspector.value(state.observation, state.selected), undefined);
  assert.equal(state.actions[0]?.enabled, false);
  selectionSession.action(0);
  assert.equal(state.monitors[0]?.value, 1);
  selectionSession.initialize();
  assert.equal(state.selected, null);
} finally {
  selectionSession.dispose();
  unsubscribeSelection();
}
