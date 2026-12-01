import { Agent, Random, type RandomState, World, run } from "city-library";

{
  function typeContracts() {
    const random = Random.create();
    const person = Agent.create({ energy: 1 });
    const selected = random.sample([person], { weight: (agent) => agent.energy });
    const energy: number = selected[0]!.energy;
    const checkpoint: RandomState = random.state;
    random.state = checkpoint;
    const copied: RandomState = random.copy().state;
    const value: number = random.local(() => random.number({ min: 1, max: 3, integer: true }));
    // @ts-expect-error State metadata is readonly to callers.
    checkpoint.seed = 9;
    // @ts-expect-error Algorithm is immutable.
    random.algorithm = "other";
    // @ts-expect-error Deferred entropy construction is not advertised.
    Random.create({ seed: "random" });
    const exponential: number = random.number({ distribution: "exponential", mean: 2 });
    const poisson: number = random.number({ distribution: "poisson", mean: 150 });
    const gamma: number = random.number({ distribution: "gamma", shape: 2, rate: 1 });
    // @ts-expect-error Beta remains outside the delivered distribution overloads.
    random.number({ distribution: "beta", alpha: 2, beta: 1 });
    // @ts-expect-error Deferred raw variants are not advertised.
    random.raw({ kind: "int32" });
    return [energy, copied, value, exponential, poisson, gamma];
  }
  void typeContracts;
}

{
  function typeContracts() {
    const person = Agent.create({ energy: 10 });
    person.energy = 3;
    // @ts-expect-error Model state retains its numeric type.
    person.energy = "three";
    const world = World.create();
    const attached = world.add(person);
    const energy: number = attached.energy;
    const copied: number = person.copy().energy;
    const batch: readonly Agent<{ energy: number }>[] = world.add([person]);
    // @ts-expect-error Identity is readonly.
    person.id = "replacement";
    // @ts-expect-error World clock is readonly.
    world.tick.value = 2;
    // @ts-expect-error Known Promise callback rejects statically.
    run(world, async () => {});
    // @ts-expect-error Explicit Promise return rejects statically.
    run(world, () => Promise.resolve());
    // Spatial expansion preserves direct public movement typing.
    person.move();
    return [energy, copied, batch];
  }
  void typeContracts;
}
