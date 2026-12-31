const option = z.object({
  id: z
    .string()
    .min(1)
    .max(64)
    .describe(
      "short and unique; keep it when editing, or the option's votes are lost",
    ),
  text: z.string(),
  correct: z
    .boolean()
    .optional()
    .describe(
      "only for a quiz; viewers can't see it before voting. Unless many is true, only the first correct option stays correct",
    ),
});

export default {
  type: "core.poll",
  only: ["core.poll"],
  defaultData: () => ({
    question: "Your question",
    options: [
      { id: "a", text: "Option 1" },
      { id: "b", text: "Option 2" },
    ],
    many: false,
    quiz: false,
    hold: false,
    share: "percent",
    total: true,
    font: "Azeret Mono",
    size: 24,
    colour: "#151515",
    background: "#EEF1F4",
    bar: "#8FB0C7",
    radius: 4,
  }),
  fonts: (data) => [data.font],
  ai: {
    schema: z.object({
      question: z.string(),
      options: z
        .array(option)
        .min(MIN_POLL_OPTIONS)
        .max(MAX_POLL_OPTIONS)
        .describe("writing options replaces all of them"),
      many: z.boolean().describe("true lets a voter pick several options"),
      quiz: z
        .boolean()
        .describe(
          "true shows the correct options after voting; votes are final. Send options with it",
        ),
      hold: z
        .boolean()
        .describe(
          "true keeps the results from everyone until the presenter presses Show results",
        ),
      share: z
        .enum(POLL_SHARES)
        .describe("the number shown on each option once results show"),
      total: z.boolean().describe("show how many people voted"),
      font: z
        .string()
        .min(1)
        .describe("a font family, as listed for core.typography"),
      size: z
        .number()
        .min(8)
        .max(400)
        .describe(
          "px of an option, on a 1920×1080 slide; the question is 1.5 times it",
        ),
      colour: colourSchema.describe("text and markers"),
      background: colourSchema.describe("each option's row"),
      bar: colourSchema.describe(
        "the votes filling the row behind its text; must stand out from the row and keep the text readable",
      ),
      radius: z.number().min(0).describe("px corner radius of the rows"),
    }),
    keep: (stored, patch) => {
      const { many, options } = { ...stored, ...patch } as PollData;

      return many ? patch : { ...patch, options: oneCorrect(options) };
    },
    check: (_node, patch, deck) => {
      const font = patch.font as string | undefined;
      const problem = font && deck && fontProblem(font, deck.fonts);

      if (problem) return problem;

      const options = patch.options as PollOption[] | undefined;

      if (!options)
        return patch.quiz
          ? "Send options with quiz, at least one of them correct."
          : undefined;

      if (new Set(options.map((entry) => entry.id)).size !== options.length)
        return "Each poll option needs its own id.";

      if (patch.quiz && !options.some((entry) => entry.correct))
        return "A quiz needs at least one correct option.";
    },
  },
} satisfies ComponentTypeData;
