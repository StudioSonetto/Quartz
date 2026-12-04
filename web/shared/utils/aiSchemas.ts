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
