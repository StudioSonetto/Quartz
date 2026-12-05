export default {
  type: "core.transition",
  optional: true,
  unkeyed: ["kind", "duration", "easing"],
  defaultData: () => ({
    kind: "fade",
    duration: DEFAULT_HANDLER_DURATION,
    easing: "ease-out",
  }),
  ai: {
    schema: z.object({
      kind: z
        .enum(SLIDE_TRANSITION_KINDS)
        .describe(
          "how this changes when its slide is entered. On a slide's root it sets the slide's transition; on a node it overrides it. magic morphs a node into the node with the same type and name on the next slide",
        ),
      duration: z.number().int().min(0).max(5000).describe("ms"),
      easing: easingSchema.describe(
        `shapes the transition: ${EASING_NAMES.join(", ")}, or cubic-bezier(a,b,c,d)`,
      ),
    }),
  },
} satisfies ComponentTypeData;
