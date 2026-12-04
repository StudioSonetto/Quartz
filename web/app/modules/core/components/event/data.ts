const stateActions: readonly string[] = ["setState", "toggleState"];

export default {
  type: "core.event",
  optional: true,
  defaultData: () => ({ handlers: [] }),
  ai: {
    schema: z.object({
      handlers: z
        .array(
          z.object({
            on: z
              .enum(EVENT_TRIGGERS)
              .describe("enter fires when the slide opens"),
            action: z
              .enum(["animate", "seek", "nextSlide", "prevSlide", "goToSlide"])
              .describe("animate plays the slide's clock"),
            key: z.string().optional().describe("the key, when on is key"),
            time: z
              .number()
              .int()
              .min(0)
              .optional()
              .describe("ms to seek to, for seek"),
            slide: z
              .number()
              .int()
              .min(0)
              .optional()
              .describe("0-based slide index, for goToSlide"),
          }),
        )
        .describe(
          "what this node does on a trigger. A slide plays its clock when it opens unless some node on it has an animate handler; add one to start on a click instead. Writing handlers replaces yours; state handlers stay.",
        ),
    }),
    keep: (stored, patch) => {
      if (!patch.handlers) return patch;

      const states = ((stored.handlers ?? []) as { action: string }[]).filter(
        (handler) => stateActions.includes(handler.action),
      );

      return {
        ...patch,
        handlers: [...states, ...(patch.handlers as object[])],
      };
    },
  },
} satisfies ComponentTypeData;
