import { z } from "zod";
import type { BuildNode } from "./build";

// Passthrough keeps unlisted fields so checkAiPatch can name them.
export function componentPatches() {
  const shape = Object.fromEntries(
    allComponentData().flatMap((def) =>
      def.ai ? [[def.type, def.ai.schema.partial().passthrough()]] : [],
    ),
  ) as Record<ComponentType, z.AnyZodObject>;

  return z
    .object(shape)
    .partial()
    .catchall(z.record(z.unknown()))
    .describe("component type → the fields to set");
}

export const statePatch = z
  .record(z.record(z.unknown()))
  .describe(
    'the fields that differ from Default, with the rules of set_fields, e.g. {"core.transform": {"opacity": 0, "offset": {"y": 40}}}; merged into what it already changes',
  );

export const ms = z.number().int().multipleOf(TIME_STEP);

export const enterEntry = z
  .object({
    components: statePatch.optional(),
    delay: ms.min(0).optional().describe("ms after the slide opens; default 0"),
    length: ms.min(TIME_STEP).optional().describe("ms; default 400"),
    easing: easingSchema.optional(),
  })
  .describe(
    "how the node arrives: the look it starts in before moving to its Default look, once, when the slide opens; {} fades it in",
  );

export const hoverEntry = z
  .object({
    components: statePatch.optional(),
    length: ms.min(0).optional().describe("ms each way; default 200"),
    easing: easingSchema.optional(),
  })
  .describe("what changes while the pointer is over the node");

export function buildNode(
  patches: ReturnType<typeof componentPatches>,
): z.ZodType<BuildNode> {
  const node: z.ZodType<BuildNode> = z.lazy(() =>
    z.object({
      type: z.string().describe("a node type, e.g. core.group or core.text"),
      name: z.string().optional(),
      components: patches.optional(),
      enter: enterEntry.optional(),
      hover: hoverEntry.optional(),
      children: z.array(node).optional(),
    }),
  ) as z.ZodType<BuildNode>;

  return node;
}

export function creatableSentence() {
  const types = allNodeData().flatMap((def) =>
    def.ai ? [`${def.type} (${def.ai.describe})`] : [],
  );

  return `Node types you can create: ${types.join(", ")}.`;
}

export function optionalSentence() {
  const types = allComponentData().flatMap((def) =>
    def.optional && def.ai
      ? [`${def.type} (${def.only?.join(", ") ?? "any node"})`]
      : [],
  );

  return types.length
    ? `Optional components you can add by writing to them: ${types.join(", ")}.`
    : "";
}

export function readOnlySentence() {
  const fields = allComponentData().flatMap((def) =>
    Object.entries(def.ai?.readOnly ?? {}).map(
      ([field, meaning]) => `${def.type}.${field} (${meaning})`,
    ),
  );

  return fields.length ? `Read-only fields: ${fields.join(", ")}.` : "";
}
