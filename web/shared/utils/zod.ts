import { z as zod } from "zod";

// Layers can't resolve web/node_modules, so they share this zod.
export const z = zod;
