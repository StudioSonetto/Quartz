export default {
  type: "core.layout",
  defaultData: () => ({
    mode: "free",
    direction: "vertical",
    background: { type: "none" },
    padding: 0,
    columns: 1,
    gap: 0,
    align: "start",
    justify: "start",
    fill: false,
  }),
  syncFields: ["background"],
  ai: {
    schema: z.object({
      mode: z
        .enum(["free", "grid"])
        .describe(
          "grid lays the children out; free leaves them where they are",
        ),
      direction: z
        .enum(["vertical", "horizontal"])
        .describe("vertical: rows of `columns` cells; horizontal: one row"),
      columns: z.number().int().min(1).max(12),
      gap: z.number().min(0).describe("px between cells"),
      padding: z.number().min(0).describe("px inside the edge"),
      align: z
        .enum(["start", "center", "end"])
        .describe("vertical position of each child in its cell"),
      justify: z
        .enum(["start", "center", "end"])
        .describe("horizontal position of each child in its cell"),
      fill: z
        .boolean()
        .describe(
          "columns share the width and children fill them, so text wraps",
        ),
      background: backgroundSchema,
    }),
  },
} satisfies ComponentTypeData;
