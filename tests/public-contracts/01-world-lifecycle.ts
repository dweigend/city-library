import assert from "node:assert/strict";
import { Agent, World, run } from "city-library";

const world = World.create();
const leader = Agent.create({ energy: 5, record: { visits: 0 } });
const follower = Agent.create({ energy: 3, leader });
assert.strictEqual(world.add(leader), leader);
world.add(follower);
const membership = world.agents;

const clone = follower.copy();
assert.notEqual(clone.id, follower.id);
assert.strictEqual(clone.leader, leader);
assert.equal(clone.world, undefined);
const leaderCopy = leader.copy();
leaderCopy.record.visits++;
assert.equal(leader.record.visits, 0);

const activation: string[] = [];
run(world, () => {
  world.activate([follower, leader], ({ self }) => {
    activation.push(self.id);
    self.energy--;
  }, { order: "fixed" });
}, 2);
assert.deepEqual(activation, [follower.id, leader.id, follower.id, leader.id]);
assert.deepEqual([follower.energy, leader.energy, world.tick.value], [1, 3, 2]);

world.delete(follower);
assert.equal(follower.alive, true);
assert.strictEqual(World.create().add(follower), follower);
leader.delete();
assert.equal(leader.alive, false);
assert.deepEqual(world.agents, []);
assert.deepEqual(membership, [leader, follower]);
assert.throws(() => world.add(leader));
