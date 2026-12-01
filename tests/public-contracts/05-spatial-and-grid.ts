import assert from "node:assert/strict";
import { Agent, Grid, World, geometry } from "city-library";

const world = World.create({ x: 3, y: 3, boundary: { x: "wrap", y: "hard" } });
const grid = world.add(Grid.create(world.space!, { state: { heat: 0 } }));
const walker = world.add(Agent.create({}, { position: { x: 1, y: 0 } }));
const start = grid.fieldAt(walker)!;
assert.strictEqual(grid.agentsAt(start)[0], walker);
walker.move({ by: { x: 1 } });
assert.equal(walker.x, -1);
assert.deepEqual(grid.agentsAt(start), []);
assert.strictEqual(grid.agentsAt(grid.fieldAt(walker)!)[0], walker);

walker.move({ by: { y: 3 } });
assert.equal(walker.y, 1.5);
assert.throws(() => walker.move({ to: { x: -1, y: 2 } }), RangeError);
assert.equal(walker.y, 1.5);

const center = grid.fieldAt({ x: 0, y: 0 })!;
center.heat = 8;
grid.diffuse("heat", { rate: 1, neighborhood: "faces" });
assert.strictEqual(grid.fieldAt({ x: 0, y: 0 }), center);
assert.deepEqual(grid.fields.map(field => field.heat), [0, 2, 0, 2, 0, 2, 0, 2, 0]);
assert.equal(grid.fields.reduce((sum, field) => sum + field.heat, 0), 8);

const bounds = { from: [0, 10, 0, 20], to: [0, 100, 0, 100] } as const;
assert.deepEqual(geometry.map({ x: 0, y: 0 }, bounds), { x: 25, y: 0 });
assert.deepEqual(geometry.map({ x: 10, y: 20 }, { ...bounds, mode: "independent-axes" }), { x: 100, y: 100 });
