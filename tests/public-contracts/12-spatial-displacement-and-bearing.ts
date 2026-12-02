import assert from "node:assert/strict";
import { Agent, Grid, geometry } from "city-library";

// api-179 and api-181: aim a survey probe across a wrapped seam and toward a raised sensor.
const grid = Grid.create({ x: 5, y: 5, boundary: { x: "wrap" } });
const probe = Agent.create({}, { position: { x: 2, y: 0 } });
const station = grid.fieldAt({ x: -2, y: 0 })!;
const survey = { space: grid.space };
assert.deepEqual(geometry.displacement(probe, station, survey), { x: 1, y: 0 });
assert.deepEqual(geometry.bearing(probe, station, survey), { heading: 90 });
assert.deepEqual(geometry.displacement(probe, station, { ...survey, wrap: false }), { x: -4, y: 0 });
assert.deepEqual(geometry.bearing(probe, station, { ...survey, wrap: false }), { heading: 270 });

const equivalentPosition = { x: 7, y: 0 };
assert.equal(geometry.bearing(probe, equivalentPosition, survey), undefined);
assert.deepEqual(geometry.bearing(probe, equivalentPosition, { ...survey, wrap: false }), { heading: 90 });

const volume = { space: { x: 10, y: 10, z: 10, boundary: { z: "wrap" } } } as const;
const origin = { x: 0, y: 0, z: 4 };
const raisedSensor = { x: 2, y: 0, z: -4 };
assert.deepEqual(geometry.displacement(origin, raisedSensor, volume), { x: 2, y: 0, z: 2 });
assert.deepEqual(geometry.displacement(origin, raisedSensor, { ...volume, wrap: false }), { x: 2, y: 0, z: -8 });
assert.deepEqual(geometry.bearing(origin, raisedSensor, volume), { heading: 90, pitch: 45 });
assert.deepEqual(geometry.bearing(origin, { ...origin, z: -4 }, volume), { pitch: 90 });
assert.equal(geometry.bearing(origin, origin, volume), undefined);
assert.throws(() => geometry.displacement(probe, station, volume), TypeError);
assert.throws(() => geometry.bearing(origin, origin, { space: { x: 10, y: 10, z: 0 } }), RangeError);
