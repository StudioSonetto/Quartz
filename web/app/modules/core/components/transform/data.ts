export default {
  type: "core.transform",
  pose: true,
  units: { rotation: "°" },
  defaultData: () => ({
    position: { x: 0, y: 0, z: 0 },
    size: { width: "auto", height: "auto" },
    rotation: 0,
    scale: 1,
    offset: { x: 0, y: 0 },
    opacity: 1,
  }),
  ai: {
    schema: z.object({
      position: z
        .object({
          x: z.number(),
          y: z.number(),
          z: z.number().int().describe("stacking order; higher paints on top"),
        })
        .partial()
        .describe(
          "px on the 1920×1080 slide, plus the position of any free group above (0 for groups you create). Only children of a free-mode group use it; grid children ignore it",
        ),
      size: z
        .object({
          width: z.number().min(1),
          height: z.number().min(1),
        })
        .partial()
        .describe("px; a grid child keeps it unless the grid has fill"),
      rotation: z.number().describe("degrees, clockwise, about the centre"),
      scale: z
        .number()
        .min(0)
        .max(10)
        .describe(
          "1 = natural size; grows from the centre without moving neighbours",
        ),
      offset: z
        .object({ x: z.number(), y: z.number() })
        .partial()
        .describe("px, applied after layout; never moves other nodes"),
      opacity: z
        .number()
        .min(0)
        .max(1)
        .describe("0–1; fades the node and everything inside it"),
    }),
    fields: (node) =>
      node === "core.text" || nodeData(node)?.sizing === "derived"
        ? VISUAL_FIELDS
        : ["position", "size", ...VISUAL_FIELDS],
  },
} satisfies ComponentTypeData;
