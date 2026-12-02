import {
  Agent, Random, World, run, type ActivationContext, type ActivationSource,
  type Edge, type Field, type Grid, type LayoutGrid, type RandomState,
} from "city-library";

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

{
  function activationTypes(source: unknown) {
    const world = World.create();
    const fueledAgents: readonly Agent<{ fuel: number }>[] = [Agent.create({ fuel: 2 })];

    const agentIds: readonly (string | undefined)[] = world.activate({ kind: "agents" }, ({ self }) => {
      const agent: Agent = self;
      // @ts-expect-error A live agent selector does not guarantee model state.
      self.fuel;
      return agent.id;
    });
    const fieldCoordinates: readonly (number | undefined)[] = world.activate(
      { kind: "fields" }, ({ self }) => self.x,
    );
    const edgeDirections: readonly (boolean | undefined)[] = world.activate(
      { kind: "edges" }, ({ self }) => self.directed,
    );
    const agents: readonly Agent[] = world.select({ kind: "agents", group: "drivers" }, ({ self }) => self.alive);
    const fields: readonly Field<object, Grid | LayoutGrid>[] = world.select(
      { kind: "fields" }, ({ self }) => self.grid !== undefined,
    );
    const edges: readonly Edge[] = world.select({ kind: "edges" }, ({ self }) => self.directed);

    const levels: readonly (number | undefined)[] = world.activate(fueledAgents, ({ self }) => self.fuel);
    const selected: readonly Agent<{ fuel: number }>[] = world.select(
      new Set(fueledAgents), ({ self }) => self.fuel > 0,
    );
    const set = new Set(fueledAgents);
    const iterable: Iterable<Agent<{ fuel: number }>> = set;
    const setLevels: readonly (number | undefined)[] = world.activate(set, ({ self }) => self.fuel);
    const iterableLevels: readonly (number | undefined)[] = world.activate(iterable, ({ self }) => self.fuel);
    const singleLevel: number | undefined = world.activate(fueledAgents[0]!, ({ self }) => self.fuel);
    world.activate(source as ActivationSource<Agent>, ({ self }) => self.x);
    const selectedAgents: readonly Agent[] = world.select(source as ActivationSource<Agent>, ({ self }) => self.x > 0);

    function activateAgents<T extends Agent>(members: ActivationSource<T>, callback: (context: ActivationContext<T>) => number) {
      return world.activate(members, callback);
    }
    function selectAgents<T extends Agent>(members: ActivationSource<T>, predicate: (context: ActivationContext<T>) => boolean) {
      const result: readonly T[] = world.select(members, predicate);
      return result;
    }
    activateAgents(fueledAgents, ({ self }) => self.fuel);
    selectAgents(fueledAgents, ({ self }) => self.fuel > 0);

    // @ts-expect-error A selector cannot promise that every agent has fuel.
    world.activate<Agent<{ fuel: number }>, number>({ kind: "agents" }, ({ self }) => self.fuel);
    // @ts-expect-error A selector cannot promise that every agent has fuel.
    world.select<Agent<{ fuel: number }>>({ kind: "agents" }, ({ self }) => self.fuel > 0);
    // @ts-expect-error Priority callbacks must also accept the selector's actual member type.
    world.activate({ kind: "agents" }, ({ self }) => self.id, { priority: (agent: Agent<{ fuel: number }>) => agent.fuel });
    return [agentIds, fieldCoordinates, edgeDirections, agents, fields, edges, levels, selected,
      setLevels, iterableLevels, singleLevel, selectedAgents];
  }
  void activationTypes;
}
