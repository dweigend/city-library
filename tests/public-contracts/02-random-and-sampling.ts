import assert from "node:assert/strict";
import { Random } from "city-library";

const random = Random.create({ algorithm: "mulberry32", seed: 1 });
assert.deepEqual([random.number(), random.number(), random.number()], [
  0.6270739405881613, 0.002735721180215478, 0.5274470399599522,
]);

const normal = { distribution: "normal", mean: 5, deviation: 2 } as const;
random.number(normal);
const checkpoint = random.state;
const continuation = () => [
  random.number(normal),
  random.number({ distribution: "poisson", mean: 30 }),
  random.number({ distribution: "exponential", mean: 2 }),
];
const draws = continuation();
assert.ok(Number.isFinite(draws[0]));
assert.ok(Number.isInteger(draws[1]) && draws[1]! >= 0);
assert.ok(draws[2]! >= 0);
random.state = checkpoint;
assert.deepEqual(continuation(), draws);
const copy = random.copy();
assert.equal(copy.number(), random.number());

const depot = { name: "Depot", weight: 0 };
const library = { name: "Library", weight: 2 };
const park = { name: "Park", weight: 3 };
const sites = [depot, library, park];
const weighted = Random.create({ seed: 1 }).sample(sites, {
  sampleCount: 2, weight: site => site.weight,
});
assert.strictEqual(weighted[0], park);
assert.strictEqual(weighted[1], library);
const beforeInvalidDraw = random.state;
assert.throws(() => random.sample(sites, { weight: () => -1 }), RangeError);
assert.deepEqual(random.state, beforeInvalidDraw);
