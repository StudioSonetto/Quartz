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

export type Patches = z.infer<ReturnType<typeof componentPatches>>;

export function buildNode(
  patches: ReturnType<typeof componentPatches>,
): z.ZodType<BuildNode> {
  const node: z.ZodType<BuildNode> = z.lazy(() =>
    z.object({
      type: z.string().describe("a node type, e.g. core.group or core.text"),
      name: z.string().optional(),
      components: patches.optional(),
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
