import type { Definition } from "../models/definition.ts";
import { defineUI, type Monitor, type Observation, type ChangeUISpec, type UISpec } from "../ui/index.ts";
import { defineUI as defineSvelteUI, type Monitor as SvelteMonitor } from "../ui/svelte/index.ts";
import { model } from "../models/voting/model.ts";

{
  interface Parameters {
    seed: number;
    mode: "first" | "second";
  }
  interface Observation {
    tick: number;
    nodes: readonly { id: string }[];
    edges: readonly { id: string; from: string; to: string }[];
  }
  interface Instance {
    read(): Observation;
    advance(steps?: number): void;
    setRate(value: number): void;
  }

  /** Compile-only author tasks; never imported or executed by the application. */
  function authorContract(definition: Definition<Parameters, Instance>) {
    defineUI(definition, {
      setup: [{ field: "seed" }],
      actions: [{ label: "Rate", run: (instance) => instance.setRate(0.5) }],
      monitors: [{ label: "Tick", value: (state) => state.tick }],
      views: [
        {
          type: "network",
          label: "Network",
          nodes: (state) => state.nodes,
          edges: (state) => state.edges,
        },
      ],
    });
    defineUI(definition, {
      setup: [
        // @ts-expect-error Misspelled parameter is not part of this model.
        { field: "sead" },
      ],
      views: [],
    });
    defineUI(definition, {
      live: [
        {
          // @ts-expect-error Live controls must reference a declared parameter.
          field: "missing",
          value: (state) => state.tick,
          set: (instance) => instance.setRate(0.5),
        },
      ],
      views: [],
    });
    defineUI(definition, {
      actions: [
        {
          label: "Invalid rate",
          run(instance) {
            // @ts-expect-error A typed public action requires a numeric argument.
            instance.setRate("wrong");
          },
        },
      ],
      views: [],
    });
    defineUI(definition, {
      views: [
        {
          type: "network",
          label: "Bad network",
          // @ts-expect-error Node observations require canonical string identifiers.
          nodes: (state) => state.nodes.map(() => ({ id: 1 })),
          edges: (state) => state.edges,
        },
      ],
    });
    defineUI(definition, {
      views: [
        {
          type: "grid",
          label: "Bad grid",
          // @ts-expect-error Grid observations need dimensions and cells, not a number.
          data: (state) => state.tick,
        },
      ],
    });
  }
  void authorContract;

  /** Selected-grid author tasks, frozen before the shared renderer implementation. */
  function drawingAuthorContracts(definition: Definition<Parameters, Instance>) {
    // 1. Existing authors opt out without any changes.
    defineUI(definition, { views: [{ type: "grid", label: "Read only", data: () => ({ width: 3, height: 3, cells: [] }) }] });
    // 2. Neutral cell intents dispatch typed public actions; no rendering policy.
    defineUI(definition, {
      drawing: { enabled: () => true, intent: (model, intent) => { if (intent.phase === "begin") model.setRate(intent.position!.x); } },
      views: [{ type: "grid", label: "Draw", data: () => ({ width: 3, height: 3, cells: [] }) }],
    });
    // 3. Color widgets remain typed live bindings to declared parameters.
    defineUI(definition, { live: [{ field: "mode", widget: "color", value: () => "#ffffff", set: (model) => model.setRate(1) }], views: [] });
    // 4. Invalid gesture phases and model writes fail author compilation.
    defineUI(definition, { drawing: { enabled: () => true, intent(model, intent) {
      // @ts-expect-error Only neutral begin/move/end phases exist.
      const phase: "paint" = intent.phase;
      // @ts-expect-error Typed model actions cannot accept arbitrary renderer data.
      model.setRate(intent);
      void phase;
    } }, views: [] });
  }
  void drawingAuthorContracts;
}

{
  /** Compile-only optional/extracted monitor contracts; not a runtime fixture. */

  function optionalFormatterContracts(
    wrongScalar: { value: (state: Observation<typeof model>) => number; format?: (value: string) => string; label: string },
    wrongUnion: { value: (state: Observation<typeof model>) => number | string; format?: (value: number) => string; label: string },
    valid: Monitor<Observation<typeof model>, number>,
    validFromSvelte: SvelteMonitor<Observation<typeof model>, number>,
  ) {
    // @ts-expect-error An optional formatter still has to accept its paired numeric result.
    defineUI(model, { monitors: [wrongScalar], views: [] });
    // @ts-expect-error The same optional mismatch is rejected by the other host.
    defineSvelteUI(model, { monitors: [wrongScalar], views: [] });
    // @ts-expect-error An optional numeric formatter cannot consume every union result.
    defineUI(model, { monitors: [wrongUnion], views: [] });
    // @ts-expect-error Svelte keeps the same full-union requirement.
    defineSvelteUI(model, { monitors: [wrongUnion], views: [] });
    defineUI(model, { monitors: [valid, validFromSvelte], views: [] });
    defineSvelteUI(model, { monitors: [valid, validFromSvelte], views: [] });
  }
  void optionalFormatterContracts;
}

{
  interface Parameters { seed: number }
  interface Instance {
    read(): { tick: number; active: boolean };
    advance(count?: number): void;
    rewire(): void;
  }
  /** Compile-only public examples frozen before shared runtime implementation. */
  function authorContracts(model: Definition<Parameters, Instance>) {
    defineUI(model, { actions: [{ label: "Rewire", run: instance => instance.rewire() }], views: [] });
    defineUI(model, { views: [{ type: "network", label: "Transport",
      nodes: () => [{ id: "a", position: { x: 0, y: 0 } }, { id: "b", position: { x: 80, y: 0 } }],
      edges: () => [{ id: "ab", from: "a", to: "b", directed: true, color: "#555555", width: 2 }],
    }] });
    defineUI(model, { actions: [{ label: "Rewire a link", repeat: { label: "Keep rewiring", intervalMs: 200 },
      run: instance => instance.rewire(), enabled: state => state.active,
    }], views: [] });
    defineUI(model, { actions: [{ label: "Invalid", repeat: { label: "Repeat", intervalMs: 200 }, run(instance) {
      // @ts-expect-error A renderer/action cannot invent an untyped domain write.
      instance.rewire("silent alternate algorithm");
    } }], views: [] });
  }
  void authorContracts;
}

{
  interface Parameters { seed: number }
  interface Instance {
    read(): { tick: number; showEnergy: boolean };
    advance(count?: number): void;
    placeCenter(position: { x: number; y: number }): void;
  }
  /** Four public compile-only author tasks, frozen before the shared host extension. */
  function authorContracts(model: Definition<Parameters, Instance>) {
    // Omission retains the existing UI-owned Labels checkbox and grid drawing.
    defineUI(model, { views: [{ type: "spatial", label: "People", data: () => ({ width: 5, height: 5, agents: [{ id: "a", x: 0, y: 0, label: "25" }] }) }] });
    defineUI(model, { views: [{ type: "spatial", label: "Energy", data: state => ({ width: 5, height: 5, showLabels: state.showEnergy, agents: [{ id: "a", x: 0, y: 0, label: "25" }] }) }] });
    defineUI(model, { drawing: { toggleLabel: "Place centers", enabled: () => true, intent(instance, intent) { if (intent.phase !== "end") instance.placeCenter(intent.position); } }, views: [{ type: "spatial", label: "Centers and people", data: () => ({ width: 37, height: 38, cells: [{ id: "c", x: 0, y: 0.5, color: "#000000" }], agents: [] }) }] });
    defineUI(model, { drawing: { toggleLabel: "Place centers", enabled: () => true, intent(instance, intent) {
      // @ts-expect-error An end intent has no position and cannot mutate a center.
      if (intent.phase === "end") instance.placeCenter(intent.position);
    } }, views: [] });
  }
  void authorContracts;
}

{
  /** Compile-only public-consumer regressions; no model or browser is initialized. */

  interface Parameters { amount: number }
  interface Instance {
    read(): { parameters: Parameters };
    advance(steps?: number): void;
    apply(changes: Partial<Parameters>): void;
  }
  interface ExtendedSpec extends UISpec<Parameters, Instance> { marker?: string }
  interface ExtendedChangeSpec extends ChangeUISpec<Parameters, Instance> { marker?: string }

  function consumer(model: Definition<Parameters, Instance>) {
    const arraySpec: ExtendedSpec = {
      marker: "retained extension",
      live: { amount: { set: (instance, value) => instance.apply({ amount: value }) } },
      views: [],
    };
    defineUI(model, arraySpec);
    const common: ExtendedChangeSpec = {
      marker: "explicit default",
      change: (instance, changes) => instance.apply(changes),
      live: { amount: {} },
      views: [],
    };
    defineUI(model, common);
    // @ts-expect-error Restored UISpec retains the existing required-set write path.
    const missing: ExtendedSpec = { live: { amount: {} }, views: [] };
    // @ts-expect-error ChangeUISpec requires its explicit common action.
    const noCommonAction: ChangeUISpec<Parameters, Instance> = { live: { amount: {} }, views: [] };
    void missing; void noCommonAction;
  }
  void consumer;
}
