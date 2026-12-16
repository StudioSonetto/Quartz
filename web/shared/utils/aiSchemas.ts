export const colourSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "expected a hex colour like #1A1A1A")
  .describe("hex colour, e.g. #1A1A1A");

export const paintSchema = z.union([
  z.object({ type: z.literal("colour"), value: colourSchema }),
  z.object({ type: z.literal("none") }),
]);

export const backgroundSchema = z.union([
  ...paintSchema.options,
  z.object({
    type: z.literal("image"),
    value: z.string().describe("an image asset name from read_deck's `assets`"),
    fit: z.enum(BACKGROUND_FITS),
  }),
]);

export const knownEasing = (easing: string) =>
  (EASING_NAMES as readonly string[]).includes(easing) ||
  /^cubic-bezier\(/.test(easing);

export const easingSchema = z
  .string()
  .refine(knownEasing, "unknown easing")
  .describe(
    `shapes the move into this key: ${EASING_NAMES.join(", ")}, or cubic-bezier(a,b,c,d)`,
  );

export const vec3Schema = z.object({
  x: z.number(),
  y: z.number(),
  z: z.number(),
});

export function aiFields(type: ComponentType, node?: NodeType): string[] {
  const ai = componentData(type)?.ai;
  const all = Object.keys(ai?.schema.shape ?? {});

  const allowed = node && ai?.fields?.(node);

  return allowed ? all.filter((key) => allowed.includes(key)) : all;
}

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
