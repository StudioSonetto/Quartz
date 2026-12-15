export const FONTSHARE_CSS = "https://api.fontshare.com/v2/css";

export const fonts = [
  "Alpino",
  "Amulya",
  "Archivo",
  "Asap",
  "Author",
  "Azeret Mono",
  "Bespoke Sans",
  "Bespoke Serif",
  "Bespoke Slab",
  "Bespoke Stencil",
  "Bevellier",
  "Bonny",
  "Boska",
  "Britney",
  "Chillax",
  "Chubbo",
  "Clash Display",
  "Clash Grotesk",
  "Crimson Pro",
  "Dancing Script",
  "Epilogue",
  "Erode",
  "Excon",
  "Expose",
  "Familjen Grotesk",
  "Fira Sans",
  "Gambarino",
  "Gambetta",
  "General Sans",
  "Hind",
  "Hoover",
  "Kalam",
  "Karma",
  "Khand",
  "Kohinoor Zerone",
  "Literata",
  "Lora",
  "Manrope",
  "Melodrama",
  "Merriweather Sans",
  "Montserrat",
  "Neco",
  "New Title",
  "Nippo",
  "Nunito",
  "Oswald",
  "Outfit",
  "Pally",
  "Panchang",
  "Paquito",
  "Pilcrow Rounded",
  "Plein",
  "Plus Jakarta Sans",
  "Poppins",
  "Pramukh Rounded",
  "Public Sans",
  "Quicksand",
  "Quilon",
  "Rajdhani",
  "Ranade",
  "Recia",
  "Red Hat Display",
  "Roundo",
  "Rowan",
  "Satoshi",
  "Sentient",
  "Sharpie",
  "Sora",
  "Space Grotesk",
  "Spline Sans",
  "Styro",
  "Supreme",
  "Switzer",
  "Synonym",
  "Tabular",
  "Technor",
  "Teko",
  "Telma",
  "Trench Slab",
  "Work Sans",
  "Zodiak",
] as const;

export const FONT_CATALOGUE: ReadonlySet<string> = new Set<string>(fonts);

export const fontProblem = (font: string, used: ReadonlySet<string>) =>
  FONT_CATALOGUE.has(font) || used.has(font)
    ? undefined
    : `${font} isn't a Quartz font or one this deck uses; pick a listed family`;

export function fontsIn(
  rows: readonly { type: ComponentType; data: Record<string, any> }[],
): string[] {
  const used = rows.flatMap(
    (row) => componentData(row.type)?.fonts?.(row.data) ?? [],
  );

  return [...new Set(used)].filter(
    (font): font is string => typeof font === "string" && !!font,
  );
}

export function fontSlug(family: string): string {
  return family.toLowerCase().replace(/\s+/g, "-");
}
