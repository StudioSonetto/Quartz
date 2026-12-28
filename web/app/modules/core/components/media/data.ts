export default {
  type: "core.media",
  fitsBox: true,
  defaultData: () => ({
    src: "",
    fit: "cover",
    borderRadius: 0,
    ...MEDIA_DEFAULTS,
  }),
  ...mediaFields("src"),
  ai: {
    schema: z.object({
      src: z.string().describe("an asset name from read_deck's `assets`"),
      fit: z.enum(["cover", "contain", "fill"]),
      borderRadius: z.number().min(0).describe("px"),
    }),
  },
} satisfies ComponentTypeData;
