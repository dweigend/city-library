import type { bindFields, Field } from "./field.ts";
import { gridIdentity, type GridMembership } from "./membership.ts";
import { diffuseValues, type DiffusionSlots } from "./algorithms/diffusion.ts";
import { finite, validateOptions } from "./validate-options.ts";

interface Position {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}
type Boundary = "hard" | "wrap";
interface GridSpace extends Position {
  readonly dimensions: 2 | 3;
  readonly boundary: Readonly<{ x: Boundary; y: Boundary; z?: Boundary }>;
}

type GridField<F extends object, Agent extends Position> = Field<F, Grid<F, Agent>>;
interface GridCapabilities<Agent extends Position> extends ReturnType<typeof bindFields> {
  registerGrid(grid: object): void;
  position(value: Position, dimensions: 2 | 3): Position;
  wrap(value: number, extent: number): number;
  bindOccupancy<F extends object>(
    dimensions: 2 | 3,
    locate: (agent: Agent) => F | undefined,
  ): (grid: object, field: F, source: unknown) => readonly Agent[];
}

type NumericKey<F> = Extract<
  { [K in keyof F]-?: F[K] extends number ? K : never }[keyof F],
  string
>;
/** Regular centered 2D or 3D cells over a Space; Fields are canonical identities. */
export interface Grid<F extends object, Agent extends Position> extends GridMembership {
  readonly space: GridSpace;
  readonly cellSize: number;
  /** Detached array of all Fields, x fastest, then y, then z. */
  readonly fields: readonly GridField<F, Agent>[];
  /**
   * The Field containing the position. Wrapped axes wrap the position;
   * hard axes return undefined outside the Space. Upper bounds belong to the last cell.
   */
  fieldAt(position: Position): GridField<F, Agent> | undefined;
  /** Distinct adjacent Fields, wrapping across wrapped axes; neighborhood defaults to "moore". */
  neighbors(
    field: GridField<F, Agent>,
    options?: { neighborhood?: "faces" | "moore" },
  ): readonly GridField<F, Agent>[];
  /** Living Agents of an explicit source located in the Field, in first-seen order. */
  agentsAt<T extends Agent>(
    field: GridField<F, Agent>,
    options: { source: Iterable<T> },
  ): readonly T[];
  /** Agents of the attached World located in the Field, in admission order. */
  agentsAt(field: GridField<F, Agent>): readonly Agent[];
  /**
   * One explicit diffusion step for an own writable numeric Field property.
   * Each Field keeps (1 - rate) of its value and shares the rest equally among
   * its neighborhood slots; a slot beyond a hard boundary returns its share.
   * Defaults: rate 0.25, neighborhood "faces". Every value is validated before
   * any Field changes.
   */
  diffuse(
    property: NumericKey<F>,
    options?: { rate?: number; neighborhood?: "faces" | "moore" },
  ): void;
}
const axes = ["x", "y", "z"] as const;
const maximumFields = 1_000_000;
const defaultDiffusionRate = 0.25;

export function createRegularGrid<F extends object, Agent extends Position>(
  space: GridSpace,
  initial: F,
  requestedCellSize: unknown,
  { cloneFieldState, createField, registerGrid, position, wrap, bindOccupancy }: GridCapabilities<Agent>,
): Grid<F, Agent> {
  const cellSize = finite(requestedCellSize ?? 1);
  if (cellSize <= 0) throw new RangeError("Cell size must be positive.");
  const counts = axes
    .slice(0, space.dimensions)
    .map((axis) => space[axis]! / cellSize);
  if (counts.some((count) => !Number.isSafeInteger(count) || count <= 0))
    throw new RangeError("Space must contain whole cells.");
  const size = counts.reduce((a, b) => a * b, 1);
  if (!Number.isSafeInteger(size) || size > maximumFields)
    throw new RangeError("Too many fields.");
  // Validate the initial state once before allocation; every Field clones it again.
  cloneFieldState(initial);
  const fields: GridField<F, Agent>[] = [];
  const indices = new Map<GridField<F, Agent>, number>();
  const diffusionSlots = new Map<"faces" | "moore", DiffusionSlots>();
  function checkArguments(args: IArguments, min: number, max: number) {
    if (
      args.length < min ||
      args.length > max ||
      Array.from(args).some((value) => value === undefined)
    )
      throw new TypeError(
        "Invalid Grid method arguments or undefined placeholder.",
      );
  }
  function requireField(field: GridField<F, Agent>): number {
    const index = indices.get(field);
    if (index === undefined)
      throw new TypeError("Expected a field of this Grid.");
    return index;
  }
  function coordinates(index: number): number[] {
    const x = index % counts[0]!,
      y = Math.floor(index / counts[0]!) % counts[1]!;
    return space.dimensions === 2
      ? [x, y]
      : [x, y, Math.floor(index / (counts[0]! * counts[1]!))];
  }
  function adjacentIndex(index: readonly number[], offset: readonly number[]): number | undefined {
    let target = 0;
    let stride = 1;
    for (let axis = 0; axis < space.dimensions; axis++) {
      const count = counts[axis]!;
      let value = index[axis]! + offset[axis]!;
      if (value < 0 || value >= count) {
        if (space.boundary[axes[axis]!] !== "wrap") return undefined;
        value = ((value % count) + count) % count;
      }
      target += value * stride;
      stride *= count;
    }
    return target;
  }
  // Inputs come from position validation or canonical Agent coordinates.
  // Occupancy can locate candidates without allocating position or index arrays.
  function cellIndex(value: number, axis: 0 | 1 | 2): number | undefined {
    const name = axes[axis];
    const extent = space[name]!;
    if (space.boundary[name] === "wrap") value = wrap(value, extent);
    else if (value < -extent / 2 || value > extent / 2) return undefined;
    const half = extent / 2;
    const last = counts[axis]! - 1;
    const index = Math.min(last, Math.floor((value + half) / cellSize));
    // The translated quotient can round across an interior cell boundary.
    if (index > 0 && value < index * cellSize - half) return index - 1;
    if (index < last && value >= (index + 1) * cellSize - half) return index + 1;
    return index;
  }
  function fieldAtCoordinates(x: number, y: number, z?: number): GridField<F, Agent> | undefined {
    const ix = cellIndex(x, 0);
    const iy = cellIndex(y, 1);
    if (ix === undefined || iy === undefined) return undefined;
    if (space.dimensions === 2) return fields[ix + counts[0]! * iy];
    const iz = cellIndex(z!, 2);
    return iz === undefined ? undefined : fields[ix + counts[0]! * (iy + counts[1]! * iz)];
  }
  // Diffusion uses directional slots, including repeated/self targets on tiny wraps.
  // Neighbor queries separately deduplicate canonical identities.
  function slots(neighborhood: "faces" | "moore"): number[][] {
    const result: number[][] = [];
    const zReach = space.dimensions === 3 ? 1 : 0;
    for (let z = -zReach; z <= zReach; z++)
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++) {
          if (x === 0 && y === 0 && z === 0) continue;
          if (
            neighborhood === "faces" &&
            Math.abs(x) + Math.abs(y) + Math.abs(z) !== 1
          )
            continue;
          result.push(space.dimensions === 2 ? [x, y] : [x, y, z]);
        }
    return result;
  }
  function slotsForDiffusion(mode: "faces" | "moore"): DiffusionSlots {
    const cached = diffusionSlots.get(mode);
    if (cached) return cached;

    const offsets = slots(mode);
    const slotsPerField = offsets.length;
    const targets = new Int32Array(size * slotsPerField);
    for (let source = 0; source < size; source++) {
      const index = coordinates(source);
      for (let slot = 0; slot < slotsPerField; slot++) {
        targets[source * slotsPerField + slot] = adjacentIndex(index, offsets[slot]!) ?? source;
      }
    }
    const topology = { targets, slotsPerField };
    diffusionSlots.set(mode, topology);
    return topology;
  }
  function neighborhood(value: unknown, defaultValue: "faces" | "moore") {
    const result = value ?? defaultValue;
    if (result !== "faces" && result !== "moore")
      throw new TypeError("Invalid neighborhood.");
    return result;
  }
  const queryOccupancy = bindOccupancy(space.dimensions,
    (agent) => fieldAtCoordinates(agent.x, agent.y, agent.z));
  const grid: Grid<F, Agent> = {
    [gridIdentity]: true,
    space,
    cellSize,
    get fields() {
      return Object.freeze([...fields]);
    },
    fieldAt(value) {
      checkArguments(arguments, 1, 1);
      const point = position(value, space.dimensions);
      return fieldAtCoordinates(point.x, point.y, point.z);
    },
    neighbors(field, options = {}) {
      checkArguments(arguments, 1, 2);
      const index = coordinates(requireField(field));
      const opts = validateOptions(options, ["neighborhood"]);
      const result = new Set<GridField<F, Agent>>();
      for (const offset of slots(neighborhood(opts.neighborhood, "moore"))) {
        const target = adjacentIndex(index, offset);
        if (target !== undefined && fields[target] !== field) result.add(fields[target]!);
      }
      return Object.freeze([...result]);
    },
    agentsAt: function agentsAt(
      field: GridField<F, Agent>,
      options?: { source: Iterable<Agent> },
    ) {
      checkArguments(arguments, 1, 2);
      requireField(field);
      const opts = validateOptions(arguments.length === 1 ? {} : options, ["source"]);
      return queryOccupancy(grid, field, opts.source);
    } as Grid<F, Agent>["agentsAt"],
    diffuse(property, options = {}) {
      checkArguments(arguments, 1, 2);
      const opts = validateOptions(options, ["rate", "neighborhood"]);
      const rate = finite(opts.rate ?? defaultDiffusionRate);
      if (rate < 0 || rate > 1)
        throw new RangeError("Diffusion rate must be in [0,1].");
      const mode = neighborhood(opts.neighborhood, "faces");
      // Validate all sources and outputs before committing any field.
      const old = fields.map((field) => {
        const descriptor = Object.getOwnPropertyDescriptor(field, property);
        if (!descriptor || !("value" in descriptor) || !descriptor.writable)
          throw new TypeError(
            "Diffusion needs an own writable numeric property.",
          );
        return finite(descriptor.value);
      });
      if (rate === 0) return;
      const next = diffuseValues(old, rate, slotsForDiffusion(mode));
      for (let index = 0; index < fields.length; index++)
        Object.defineProperty(fields[index]!, property, { value: next[index] });
    },
  };
  registerGrid(grid);
  for (let index = 0; index < size; index++) {
    const indicesValue = coordinates(index);
    const field = createField(initial, grid, {
      x: -space.x / 2 + (indicesValue[0]! + 0.5) * cellSize,
      y: -space.y / 2 + (indicesValue[1]! + 0.5) * cellSize,
      ...(space.dimensions === 3
        ? { z: -space.z! / 2 + (indicesValue[2]! + 0.5) * cellSize }
        : {}),
    });
    fields.push(field);
    indices.set(field, index);
  }
  return Object.freeze(grid);
}
