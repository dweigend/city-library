import { Agent, Graph, Grid, Random, World, geometry, topology } from "city-library";
import { create as createFlocking } from "../../models/flocking/model.ts";

type Benchmark = { name: string; prepare: () => () => number | void };

const timedIterationCount = 3;
const wrapAgentCount = 300;
const wrapExtent = 71;
const neighborRadius = 10;
const flockingTickCount = 10;
const graphNodeCount = 2_000;
const edgeOffsets = [1, 2];
const worldAgentCount = 2_000;
const gridExtent = 50;
const diffusionTickCount = 50;
const areaCallCount = 2_000;
const splitCallCount = 500;

function wrapAgents(): readonly Agent[] {
  const random = Random.create({ seed: 1 });
  const world = World.create({ x: wrapExtent, y: wrapExtent, boundary: "wrap" }, { random });
  return world.add(Array.from({ length: wrapAgentCount }, () => Agent.create({}, {
    position: {
      x: random.number() * wrapExtent - wrapExtent / 2,
      y: random.number() * wrapExtent - wrapExtent / 2,
    },
  })));
}

function prepareWrapNeighbors() {
  const agents = wrapAgents();
  return () => {
    let neighborCount = 0;
    for (const agent of agents) neighborCount += agent.neighbors({ radius: neighborRadius }).length;
    return neighborCount;
  };
}

function prepareWrapDistances() {
  const agents = wrapAgents();
  return () => {
    let distance = 0;
    for (const agent of agents) {
      for (const target of agents) distance += agent.distanceTo(target);
    }
    return distance;
  };
}

function prepareFlocking() {
  const flocking = createFlocking();
  return () => flocking.advance(flockingTickCount);
}

function buildAndQueryGraph(): number {
  const graph = Graph.create<{ index: number }>();
  const nodes = Array.from({ length: graphNodeCount }, (_, index) => graph.nodes.add({ index }));
  for (const from of nodes) {
    for (const offset of edgeOffsets) {
      const to = nodes[(from.index + offset) % nodes.length]!;
      graph.edges.add({ from, to });
    }
  }
  let matchCount = 0;
  for (const from of nodes) {
    const next = nodes[(from.index + 1) % nodes.length]!;
    matchCount += graph.neighbors(from).length + graph.edges.between(from, next).length;
  }
  return graph.edges.size + matchCount;
}

function prepareAddAgents() {
  const world = World.create();
  const agents = Array.from({ length: worldAgentCount }, () => Agent.create());
  return () => {
    for (const agent of agents) world.add(agent);
  };
}

function prepareDiffusion() {
  const grid = Grid.create({ x: gridExtent, y: gridExtent }, { state: { heat: 0 } });
  // The origin lies inside the grid, so it always has a field.
  const source = grid.fieldAt({ x: 0, y: 0 })!;
  source.heat = 1;
  return () => {
    for (let tick = 0; tick < diffusionTickCount; tick += 1) grid.diffuse("heat");
    return source.heat;
  };
}

function prepareArea() {
  const layout = topology.square({ columnCount: 1, rowCount: 1 });
  const options = { shape: layout.polygon({ cell: 0 }) };
  return () => {
    let area = 0;
    for (let call = 0; call < areaCallCount; call += 1) area += geometry.area(options);
    return area;
  };
}

function prepareSplit() {
  const layout = topology.square({ columnCount: 1, rowCount: 1 });
  const options = {
    shape: layout.polygon({ cell: 0 }),
    point: { x: 0.5, y: 0.5 },
    direction: { x: 0, y: 1 },
  };
  return () => {
    let partCount = 0;
    for (let call = 0; call < splitCallCount; call += 1) partCount += geometry.split(options).parts.length;
    return partCount;
  };
}

const benchmarks: readonly Benchmark[] = [
  { name: "wrap-neighbors", prepare: prepareWrapNeighbors },
  { name: "wrap-distanceTo", prepare: prepareWrapDistances },
  { name: "flocking-10-ticks", prepare: prepareFlocking },
  { name: "graph-build-2k-4k", prepare: () => buildAndQueryGraph },
  { name: "world-add-2k-agents", prepare: prepareAddAgents },
  { name: "grid-diffuse-50x50", prepare: prepareDiffusion },
  { name: "planar-area-2k", prepare: prepareArea },
  { name: "planar-split-500", prepare: prepareSplit },
];

function measure({ name, prepare }: Benchmark): string {
  const expected = prepare()();
  const elapsed = Array.from({ length: timedIterationCount }, () => {
    const run = prepare();
    const start = performance.now();
    const result = run();
    const milliseconds = performance.now() - start;
    if (result !== expected) throw new Error(`${name} produced inconsistent results.`);
    return milliseconds;
  });
  const median = [...elapsed].sort((first, second) => first - second)[1]!;
  return `| ${name} | ${[...elapsed, median].map((value) => value.toFixed(3)).join(" | ")} |`;
}

console.log("| Benchmark | Run 1 (ms) | Run 2 (ms) | Run 3 (ms) | Median (ms) |");
console.log("| --- | ---: | ---: | ---: | ---: |");
for (const benchmark of benchmarks) console.log(measure(benchmark));
