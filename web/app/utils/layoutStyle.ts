export type BackgroundFit = (typeof BACKGROUND_FITS)[number];

export type Background =
  | { type: "none" }
  | { type: "colour"; value: string }
  | { type: "image"; value: string; fit: BackgroundFit };

const NONE: Background = { type: "none" };

export function coerceBackground(background: unknown): Background {
  if (typeof background === "string") {
    return background === "" || background === "transparent"
      ? NONE
      : { type: "colour", value: background };
  }

  if (background && typeof background === "object") {
    const bg = background as Record<string, any>;

    if (bg.type === "colour") {
      return { type: "colour", value: bg.value ?? "" };
    }

    if (bg.type === "image") {
      return {
        type: "image",
        value: bg.value ?? "",
        fit: (bg.fit as BackgroundFit) ?? "cover",
      };
    }
  }

  return NONE;
}

export function backgroundStyle(
  background: unknown,
  resolveUrl?: (name: string) => string | undefined,
): Record<string, string> {
  const bg = coerceBackground(background);

  if (bg.type === "none") return {};

  if (bg.type === "colour") return { backgroundColor: bg.value };

  const imageUrl = bg.value ? resolveUrl?.(bg.value) : undefined;

  if (!imageUrl) return {};

  if (bg.fit === "tile") {
    return {
      backgroundImage: `url("${imageUrl}")`,
      backgroundRepeat: "repeat",
    };
  }

  return {
    backgroundImage: `url("${imageUrl}")`,
    backgroundSize: bg.fit === "fill" ? "100% 100%" : bg.fit,
    backgroundRepeat: "no-repeat",
    backgroundPosition: "center",
  };
}

export function gridStyle(
  layout: Record<string, any>,
  scale = 1,
): Record<string, string> {
  const base = {
    display: "grid",
    gap: `${layout.gap * scale}px`,
    padding: `${layout.padding * scale}px`,
    alignItems: layout.align,
    justifyItems: layout.justify,
    alignContent: layout.align,
    justifyContent: layout.justify,
  };

  const track = layout.fill ? "minmax(0, 1fr)" : "max-content";
  if (layout.widths?.length)
    return {
      ...base,
      gridTemplateColumns: layout.widths
        .map((w: number) => `minmax(0, ${w}fr)`)
        .join(" "),
      ...(layout.direction === "horizontal" && { gridAutoFlow: "column" }),
    };

  return layout.direction === "horizontal"
    ? { ...base, gridAutoFlow: "column", gridAutoColumns: track }
    : { ...base, gridTemplateColumns: `repeat(${layout.columns}, ${track})` };
}
