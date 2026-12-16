export default {
  type: "core.syntax",
  kinds: ["type"],
  defaultData: () => ({
    language: "typescript",
    theme: "github-dark",
    background: { type: "none" },
    padding: 24,
    radius: 8,
  }),
  ai: {
    schema: z.object({
      language: z.enum(CODE_LANGUAGES),
      theme: z.enum(CODE_THEMES),
      background: paintSchema.describe("none lets the theme paint its own"),
      padding: z.number().min(0).describe("px"),
      radius: z.number().min(0).describe("px corner radius"),
    }),
  },
} satisfies ComponentTypeData;
