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
              .describe(
                "enter fires when the slide opens; hover fires each time the pointer comes in, and nothing fires when it leaves, so for a look that ends then, use `hover` in set_states",
              ),
            action: z
              .enum(EVENT_ACTIONS)
              .describe(
                "animate plays the slide's clock; toggleState enters a state, and the next time returns to Default; setState enters it and stays",
              ),
            state: z
              .string()
              .optional()
              .describe(
                'one of this node\'s states, for setState and toggleState; "" is Default',
              ),
            duration: z
              .number()
              .int()
              .min(0)
              .optional()
              .describe("ms the move to that state takes; default 400"),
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
          "what this node does on a trigger. A slide plays its clock when it opens unless some node on it has an animate handler; add one to start on a click instead. Writing handlers replaces all of them.",
        ),
    }),
  },
} satisfies ComponentTypeData;
