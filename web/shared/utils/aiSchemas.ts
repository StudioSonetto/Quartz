export const colourSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .describe("hex colour, e.g. #1A1A1A");

export const paintSchema = z.union([
  z.object({ type: z.literal("colour"), value: colourSchema }),
  z.object({ type: z.literal("none") }),
]);

export const vec3Schema = z.object({
  x: z.number(),
  y: z.number(),
  z: z.number(),
});

export const aiFields = (type: ComponentType): string[] =>
  Object.keys(componentData(type)?.ai?.schema.shape ?? {});

// Claude adds an optional component by writing to it.
export const aiAttachable = (node: NodeType, type: ComponentType) =>
  !!componentData(type)?.optional &&
  !!componentData(type)?.ai &&
  canAttach(node, type);

export const aiHolds = (node: NodeType, type: ComponentType) =>
  isGuaranteed(node, type) || aiAttachable(node, type);

export const aiOptional = (node: NodeType) =>
  allComponentData()
    .filter(
      (def) => !isGuaranteed(node, def.type) && aiAttachable(node, def.type),
    )
    .map((def) => def.type);

// Tool descriptions load once per chat; a refusal is always current.
export function noComponent(node: NodeType, type: ComponentType) {
  const takes = aiOptional(node);

  return takes.length
    ? `${node} has no ${type}; it can take ${takes.join(", ")}`
    : `${node} has no ${type}`;
}
