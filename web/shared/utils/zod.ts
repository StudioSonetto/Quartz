import { z as zod } from "zod";

// One zod for every layer: a sibling-checkout layer can't resolve web/node_modules.
export const z = zod;
