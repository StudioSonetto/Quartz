export default {
  type: "core.transition",
  unkeyed: ["kind", "duration", "easing"],
  defaultData: () => ({
    kind: "none",
    duration: DEFAULT_HANDLER_DURATION,
    easing: "ease-out",
  }),
  ai: {
    schema: z.object({
      kind: z
        .enum(SLIDE_TRANSITION_KINDS)
        .describe(
          "how the deck moves to this slide; only a slide's root has it. magic morphs each node into the one with the same type and name on this slide, except nodes with their own `enter`",
        ),
      duration: z.number().int().min(0).max(5000).describe("ms"),
      easing: easingSchema.describe(
        `shapes the transition: ${EASING_NAMES.join(", ")}, or cubic-bezier(a,b,c,d)`,
      ),
    }),
  },
} satisfies ComponentTypeData;
