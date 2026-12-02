import { bindTopology } from "../polygon-layout/topology/index.ts";
import { isRandom } from "./random.ts";
import { spatial } from "./spatial.ts";

export type { Layout, BoundarySegment } from "../polygon-layout/topology/layout.ts";

export const topology = /*#__PURE__*/ bindTopology(spatial.position, isRandom);
