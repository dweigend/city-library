import { normalizeSpace, wrap, type Space } from "../geometry/space.ts";
import { bindFields, type Field as CoreField } from "../grid/field.ts";
import { createRegularGrid, type Grid as CoreGrid } from "../grid/grid.ts";
import type { Layout } from "../polygon-layout/topology/layout.ts";
import type { Agent } from "./agent.ts";
import { createLayoutGrid, type LayoutGrid } from "./layout-grid.ts";
import { issueId, registerFramework } from "./lifecycle.ts";
import { bindOccupancy } from "./occupancy.ts";
import { spatial } from "./spatial.ts";
import { cloneModelState, validateOptions } from "./state.ts";

export type { GridMembership } from "../grid/membership.ts";
export type { LayoutGrid, LayoutField } from "./layout-grid.ts";
export type Grid<F extends object = {}> = CoreGrid<F, Agent>;
export type Field<F extends object = {}, Owner extends object = Grid<F>> = CoreField<F, Owner>;

const defaultSpace: Space = /*#__PURE__*/ Object.freeze({ x: 40, y: 40 });
const fields = /*#__PURE__*/ bindFields({
  issueId,
  registerField: field => registerFramework(field, "field"),
  cloneState: cloneModelState,
});
const regularGridCapabilities = {
  ...fields,
  registerGrid: (grid: object) => registerFramework(grid, "grid"),
  position: spatial.position,
  wrap,
  bindOccupancy,
};

/**
 * Adds a detached Grid. A `{ layout, state }` record creates a LayoutGrid;
 * otherwise the Space (default 40 by 40) must contain whole cells of
 * `cellSize` (default 1), with at most one million Fields.
 */
function create<F extends object>(options: { layout: Layout; state: F }): LayoutGrid<F>;
function create<F extends object>(
  space: Space,
  options: { state: F; cellSize?: number; boundary?: Space["boundary"] },
): Grid<F>;
function create(
  space?: Space,
  options?: { cellSize?: number; boundary?: Space["boundary"] },
): Grid<{}>;
function create<F extends object>(
  input: Space | { layout: Layout; state: F } = defaultSpace,
  options: { state?: F; cellSize?: number; boundary?: Space["boundary"] } = {},
): Grid<F> | LayoutGrid<F> {
  if (
    arguments.length > 2 ||
    (arguments.length > 0 && arguments[0] === undefined) ||
    (arguments.length > 1 && arguments[1] === undefined)
  ) {
    throw new TypeError("Grid.create accepts Space and options without placeholders.");
  }
  if (typeof input === "object" && input !== null && Object.hasOwn(input, "layout")) {
    if (arguments.length !== 1) throw new TypeError("Layout Grid.create accepts one options record.");
    return createLayoutGrid(input as { layout: Layout; state: F }, fields);
  }
  const opts = validateOptions(options, ["state", "cellSize", "boundary"]);
  const space = normalizeSpace(input, opts.boundary as Space["boundary"]);
  const initial = (Object.hasOwn(opts, "state") ? opts.state : {}) as F;
  return createRegularGrid<F, Agent>(space, initial, opts.cellSize, regularGridCapabilities);
}
export const Grid = /*#__PURE__*/ Object.freeze({ create });
