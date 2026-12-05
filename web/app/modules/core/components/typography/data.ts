// A bare `fonts` is the DOM's document.fonts global, not the catalogue.
import { fonts } from "~~/shared/utils/fonts";

const marks = {
  font: z
    .string()
    .min(1)
    .describe(
      `a font family: ${fonts.join(", ")}; or keep a family the deck already uses`,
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
  opacity: z.number().min(0).max(1),
  colour: colourSchema,
  style: z.array(z.enum(TEXT_STYLES)),
} satisfies Record<(typeof MARK_KEYS)[number], unknown>;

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
    opacity: 1,
  }),
  ai: {
    schema: z.object({
      content: z
        .union([z.string(), z.array(run).min(1)])
        .describe(
          `plain text, or runs to style part of it: [{"text":"work"},{"text":".","marks":{"colour":"#FF5A2A"}}]. A run's marks override the box's fields for that run only`,
        ),
      ...marks,
      alignment: z.enum(["left", "center", "right", "justify"]),
      lineHeight: z
        .number()
        .min(0.5)
        .max(3)
        .describe("× size; about 0.9–1.05 for large display type"),
    }),
  },
} satisfies ComponentTypeData;
