import assert from "node:assert/strict";
import { geometry, Grid, Random, topology, type LayoutGrid } from "city-library";

const parcels = topology.square({ columnCount: 2, rowCount: 1 });
const [west, east] = parcels.cells;
const merged = geometry.merge({ layout: parcels, cells: [west!, east!] });
assert.equal(merged.status, "ok");
assert.equal(geometry.area({ shape: merged.shape }), 2);
assert.deepEqual(merged.sourceCells, [west, east]);
assert.equal(geometry.contains(merged.shape, { x: 1, y: 0.5 }), true);
assert.equal(geometry.contains(merged.shape, { x: 3, y: 0.5 }), false);

const split = geometry.split({ shape: merged.shape, point: { x: 1, y: 0 }, direction: { x: 0, y: 1 } });
assert.equal(split.status, "ok");
assert.deepEqual(split.parts.map(shape => geometry.area({ shape })), [1, 1]);
assert.notStrictEqual(split.parts[0], merged.shape);

const random = Random.create({ seed: 7 });
const patch = topology.quadrilaterals({ ringCount: 1, random });
assert.equal(patch.cells.length, 14);
const before = patch.cells.map(cell => patch.polygon({ cell }));
assert.ok(before.every(polygon => polygon.coordinates[0]?.length === 5));
const checkpoint = random.state;
const revised = topology.relax({ layout: patch, method: "square-target", iterationCount: 1 });
const grid: LayoutGrid<{ trips: number }> = Grid.create({ layout: revised, state: { trips: 0 } });
assert.notStrictEqual(revised, patch);
assert.deepEqual(revised.cells, patch.cells);
assert.deepEqual(patch.cells.map(cell => patch.polygon({ cell })), before);
assert.notDeepEqual(revised.cells.map(cell => revised.polygon({ cell })), before);
assert.deepEqual(revised.cells.map(cell => revised.neighbors({ cell })), patch.cells.map(cell => patch.neighbors({ cell })));
assert.deepEqual(random.state, checkpoint);
assert.deepEqual(grid.fields.map(field => field.trips), Array.from({ length: 14 }, () => 0));
