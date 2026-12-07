// A bare `fonts` is the DOM's document.fonts global, not the catalogue.
import { FONT_CATALOGUE, fonts } from "~~/shared/utils/fonts";

const boxMarks = {
  font: z
    .string()
    .min(1)
    .describe(
      `a font family: ${fonts.join(", ")}; or one the deck already uses`,
    ),
  size: z.number().min(8).max(400).describe("px, on a 1920×1080 slide"),
  weight: z
    .number()
    .int()
    .min(100)
    .max(900)
    .describe("100–900; a family lacking it shows its nearest weight"),
  letterSpacing: z
    .number()
    .min(-20)
    .max(40)
    .describe(
      "px; slightly negative for large display type, positive for small uppercase labels",
    ),
  textTransform: z.enum(TEXT_TRANSFORMS),
  colour: colourSchema,
  style: z.array(z.enum(TEXT_STYLES)),
};

const marks = {
  ...boxMarks,
  opacity: z.number().min(0).max(1),
} satisfies Record<(typeof MARK_KEYS)[number], unknown>;

const usedFonts = (data: Record<string, any>) => [
  data.font as string | undefined,
  ...(Array.isArray(data.content) ? data.content : []).map(
    (run: { marks?: { font?: string } }) => run.marks?.font,
  ),
];

const run = z.object({
  text: z.string(),
  marks: z.object(marks).partial().optional(),
});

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
  }),
  fonts: usedFonts,
  ai: {
    check: (_node, patch, deck) => {
      if (!deck) return;

      const unknown = usedFonts(patch).find(
        (font) => font && !FONT_CATALOGUE.has(font) && !deck.fonts.has(font),
      );

      if (unknown)
        return `${unknown} isn't a Quartz font or one this deck uses; pick a listed family`;
    },
    schema: z.object({
      content: z
        .union([z.string(), z.array(run).min(1)])
        .describe(
          `plain text, or runs to style part of it: [{"text":"work"},{"text":".","marks":{"colour":"#FF5A2A"}}]. A run's marks override the box's fields for that run only`,
        ),
      ...boxMarks,
      alignment: z.enum(["left", "center", "right", "justify"]),
      lineHeight: z
        .number()
        .min(0.5)
        .max(3)
        .describe("× size; about 0.9–1.05 for large display type"),
    }),
  },
} satisfies ComponentTypeData;
