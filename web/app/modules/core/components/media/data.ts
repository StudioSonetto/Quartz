export default {
  type: "core.media",
  defaultData: () => ({
    src: "",
    fit: "cover",
    borderRadius: 0,
    opacity: 1,
    ...MEDIA_DEFAULTS,
  }),
  ...mediaFields("src"),
  ai: {
    schema: z.object({
      src: z.string().describe("an asset name from read_deck's `assets`"),
      fit: z.enum(["cover", "contain", "fill"]),
      borderRadius: z.number().min(0).describe("px"),
      opacity: z.number().min(0).max(1),
    }),
  },
} satisfies ComponentTypeData;
