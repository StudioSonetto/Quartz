export default {
  type: "core.shape",
  kinds: ["type"],
  defaultData: () => ({
    kind: "rect",
    fill: { type: "colour", value: "#3B82F6" },
    stroke: { type: "none" },
    strokeWidth: 0,
    radius: 0,
    corners: [...CORNERS],
    sides: 3,
  }),
  ai: {
    schema: z.object({
      kind: z
        .enum(SHAPE_KINDS)
        .describe("line draws its stroke corner to corner, so give it one"),
      radius: z
        .number()
        .min(0)
        .describe(
          "px corner radius, for rect. Too large a radius shrinks to fit the box, so 9999 rounds as far as the box allows at any size: use it for circles, pills and the shapes in corners",
        ),
      corners: z
        .array(z.enum(CORNERS))
        .describe(
          "which corners get the radius: tl, tr, br, bl. One corner on a square makes a quarter circle; tl+tr on a 2:1 rect makes a half circle; tl+br makes a leaf",
        ),
      sides: z.number().int().min(3).max(64).describe("for polygon"),
      fill: paintSchema,
      stroke: paintSchema,
      strokeWidth: z.number().min(0).describe("px"),
    }),
  },
} satisfies ComponentTypeData;
