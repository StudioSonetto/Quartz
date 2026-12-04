export default {
  type: "core.typography",
  defaultData: () => ({
    alignment: "left",
    colour: "#151515",
    content: "New Text",
    font: "Azeret Mono",
    size: 30,
    style: [],
    weight: 300,
    lineHeight: 1.2,
    letterSpacing: 0,
    textTransform: "none",
    opacity: 1,
  }),
  ai: {
    schema: z.object({
      content: z.string().describe("plain text"),
      size: z.number().min(8).max(400).describe("px, on a 1920×1080 slide"),
      colour: colourSchema,
      alignment: z.enum(["left", "center", "right", "justify"]),
    }),
  },
} satisfies ComponentTypeData;
