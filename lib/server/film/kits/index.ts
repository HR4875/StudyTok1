// The exemplar bank in prompt order (design-final §1.8). The order is also the variety check's order in scripts/kits-lint.mjs.
import { chart } from "./chart";
import { curve } from "./curve";
import { eq } from "./eq";
import { saw } from "./saw";
import { send } from "./send";
import { step } from "./step";
import { tree } from "./tree";
import type { Kit } from "./types";

export type { Arc, Kit, KitName, Lay } from "./types";

export const KITS: readonly Kit[] = [saw, curve, step, eq, chart, tree, send];
