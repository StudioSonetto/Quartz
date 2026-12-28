export default {
  type: "core.layout",
  fitsBox: true,
  kinds: ["type"],
  defaultData: () => ({
    mode: "free",
    direction: "vertical",
    background: { type: "none" },
    padding: 0,
    columns: 1,
    widths: [],
    gap: 0,
    align: "start",
    justify: "start",
    fill: false,
  }),
  syncFields: ["background", "guides"],
  rootFields: ["guides"],
  unkeyed: ["widths", "guides"],
  ai: {
    readOnly: {
      guides: [
        "the slide's margin guides: lines inset by top, right, bottom and left px.",
        "While show is true, keep content inside them;",
        "the user sets them in the editor",
      ].join(" "),
    },
    check: (_node, patch) => {
      if (
        Array.isArray(patch.widths) &&
        patch.widths.length &&
        "columns" in patch
      )
        return "send widths or columns, not both";
    },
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
      widths: z
        .array(z.number().positive())
        .max(12)
        .describe(
          "relative column widths, e.g. [3, 2] for 60/40; replaces columns and children fill them. [] for equal columns",
        ),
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
