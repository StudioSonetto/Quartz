export type SkipReason =
  | "gradient"
  | "text"
  | "image"
  | "opacity"
  | "filter"
  | "mask"
  | "clip"
  | "dash"
  | "linecap"
  | "other";

export type Paint = { type: "colour"; value: string } | { type: "none" };

export type ResolvedStyle = {
  fill: Paint;
  stroke: Paint;
  strokeWidth: number;
  fillRule: FillRule;
  opacity: number;
  skipped: SkipReason[];
};

export type Rule = {
  selector: string;
  rank: number;
  decls: Record<string, string>;
};

// Figma and Illustrator write hex; these cover hand-written files.
const NAMED: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  lime: "#00ff00",
  green: "#008000",
  blue: "#0000ff",
  yellow: "#ffff00",
  cyan: "#00ffff",
  aqua: "#00ffff",
  magenta: "#ff00ff",
  fuchsia: "#ff00ff",
  silver: "#c0c0c0",
  gray: "#808080",
  grey: "#808080",
  maroon: "#800000",
  olive: "#808000",
  purple: "#800080",
  teal: "#008080",
  navy: "#000080",
  orange: "#ffa500",
};

const INHERITED = [
  "fill",
  "stroke",
  "stroke-width",
  "fill-rule",
  "color",
  "fill-opacity",
  "stroke-opacity",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "visibility",
] as const;

const hex2 = (n: number) =>
  Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0");

const alphaOf = (a?: string) =>
  a ? (a.endsWith("%") ? parseFloat(a) / 100 : parseFloat(a)) : 1;

type Colour = { hex: string; alpha: number };

function parseColour(value: string): Colour | null {
  const v = value.trim().toLowerCase();

  if (NAMED[v]) return { hex: NAMED[v], alpha: 1 };

  const short = v.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);

  if (short) {
    const [, r, g, b] = short;

    return { hex: `#${r}${r}${g}${g}${b}${b}`, alpha: 1 };
  }

  const long = v.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/);

  if (long)
    return {
      hex: `#${long[1]}`,
      alpha: long[2] ? parseInt(long[2], 16) / 255 : 1,
    };

  const hsl = v.match(/^hsla?\(([^)]*)\)$/);

  if (hsl) return parseHsl(hsl[1]!);

  const rgb = v.match(/^rgba?\(([^)]*)\)$/);

  if (!rgb) return null;

  const parts = rgb[1]!.split(/[\s,/]+/).filter(Boolean);
  const channel = (p: string) =>
    p.endsWith("%") ? (parseFloat(p) * 255) / 100 : parseFloat(p);
  const [r, g, b] = parts.slice(0, 3).map(channel);

  if ([r, g, b].some((n) => n === undefined || Number.isNaN(n))) return null;

  return {
    hex: `#${hex2(r!)}${hex2(g!)}${hex2(b!)}`,
    alpha: alphaOf(parts[3]),
  };
}

function parseHsl(body: string): Colour | null {
  const [h, s, l, a] = body.split(/[\s,/]+/).filter(Boolean);
  const hue = parseFloat(h ?? "");
  const sat = parseFloat(s ?? "") / 100;
  const lig = parseFloat(l ?? "") / 100;

  if ([hue, sat, lig].some(Number.isNaN)) return null;

  const k = (n: number) => (n + hue / 30) % 12;
  const chroma = sat * Math.min(lig, 1 - lig);
  const f = (n: number) =>
    255 * (lig - chroma * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));

  return { hex: `#${hex2(f(0))}${hex2(f(8))}${hex2(f(4))}`, alpha: alphaOf(a) };
}

export const toHex = (value: string) => parseColour(value)?.hex ?? null;

const SIMPLE = /^([.#]?)([\w-]+)$/;

export function styleSheet(doc: Document): Rule[] {
  const text = [...doc.getElementsByTagName("style")]
    .map((s) => s.textContent ?? "")
    .join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];

  for (const [, selectors, body] of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls = parseDecls(body!);

    for (const raw of selectors!.split(",")) {
      const selector = raw.trim();
      const match = selector.match(SIMPLE);

      if (!match) continue;

      const rank = match[1] === "#" ? 3 : match[1] === "." ? 2 : 1;

      rules.push({ selector, rank, decls });
    }
  }

  return rules;
}

function parseDecls(body: string) {
  const decls: Record<string, string> = {};

  for (const part of body.split(";")) {
    const at = part.indexOf(":");

    if (at < 0) continue;

    const prop = part.slice(0, at).trim().toLowerCase();
    const value = part
      .slice(at + 1)
      .replace(/!important/, "")
      .trim();

    if (prop && value) decls[prop] = value;
  }

  return decls;
}

function matches(el: Element, selector: string) {
  const [, kind, name] = selector.match(SIMPLE)!;

  if (kind === "#") return el.getAttribute("id") === name;
  if (kind === ".") return el.classList.contains(name!);

  return el.localName === name;
}

function declarations(el: Element, sheet: Rule[]) {
  const merged: Record<string, string> = {};
  const rules = sheet
    .filter((rule) => matches(el, rule.selector))
    .sort((a, b) => a.rank - b.rank);

  for (const rule of rules) Object.assign(merged, rule.decls);

  Object.assign(merged, parseDecls(el.getAttribute("style") ?? ""));

  return (prop: string) => merged[prop] ?? el.getAttribute(prop) ?? undefined;
}

export type StyleContext = Record<
  (typeof INHERITED)[number],
  string | undefined
> & {
  skipped: Set<SkipReason>;
  hidden: boolean;
  opacity: number;
};

function parseOpacity(value = "1") {
  const n = parseFloat(value);
  const scaled = value.trim().endsWith("%") ? n / 100 : n;

  return Number.isFinite(scaled) ? Math.min(1, Math.max(0, scaled)) : 1;
}

export function styleContext(
  el: Element,
  sheet: Rule[],
  parent: StyleContext | null,
): StyleContext {
  const declared = declarations(el, sheet);
  const out = { skipped: new Set(parent?.skipped) } as StyleContext;

  const opacity = parseOpacity(declared("opacity"));

  out.hidden = declared("display") === "none" || opacity === 0;
  out.opacity = (parent?.opacity ?? 1) * opacity;

  for (const prop of INHERITED) {
    const own = declared(prop);

    out[prop] = own && own !== "inherit" ? own : parent?.[prop];
  }

  if (isSet(declared("filter"))) out.skipped.add("filter");
  if (isSet(declared("mask"))) out.skipped.add("mask");
  if (isSet(declared("clip-path"))) out.skipped.add("clip");

  return out;
}

const isSet = (v?: string) => !!v && v !== "none";

export type IdMap = Map<string, Element>;

export function idMap(doc: Document): IdMap {
  const ids: IdMap = new Map();

  for (const el of doc.querySelectorAll("[id]")) {
    const id = el.getAttribute("id")!;

    if (!ids.has(id)) ids.set(id, el);
  }

  return ids;
}

function firstStop(ids: IdMap, id: string, depth = 0): string | null {
  const gradient = ids.get(id);

  if (!gradient) return null;

  const stop = gradient.querySelector("stop");

  if (stop)
    return (
      parseDecls(stop.getAttribute("style") ?? "")["stop-color"] ??
      stop.getAttribute("stop-color") ??
      "#000000"
    );

  const href =
    gradient.getAttribute("href") ?? gradient.getAttribute("xlink:href");

  return href?.startsWith("#") && depth < 4
    ? firstStop(ids, href.slice(1), depth + 1)
    : null;
}

function paint(
  value: string | undefined,
  fallback: Paint,
  c: StyleContext,
  ids: IdMap,
  skipped: Set<SkipReason>,
): Paint {
  if (!value) return fallback;

  const v = value.trim();

  if (v === "none" || v === "transparent") return { type: "none" };

  const url = v.match(/^url\(\s*['"]?#([^'")]+)['"]?\s*\)/);

  if (url) {
    skipped.add("gradient");

    const stop = firstStop(ids, url[1]!);

    return stop ? paint(stop, { type: "none" }, c, ids, skipped) : fallback;
  }

  const colour = parseColour(
    v.toLowerCase() === "currentcolor" ? (c.color ?? "#000000") : v,
  );

  if (!colour) {
    skipped.add("other");

    return fallback;
  }

  if (colour.alpha === 0) return { type: "none" };
  if (colour.alpha < 1) skipped.add("opacity");

  return { type: "colour", value: colour.hex };
}

function layer(
  c: StyleContext,
  key: "fill" | "stroke",
  fallback: Paint,
  ids: IdMap,
  skipped: Set<SkipReason>,
): Paint {
  const opacity = parseFloat(c[`${key}-opacity`] ?? "1");

  if (opacity === 0) return NONE;
  if (opacity < 1) skipped.add("opacity");

  return paint(c[key], fallback, c, ids, skipped);
}

const BLACK: Paint = { type: "colour", value: "#000000" };
const NONE: Paint = { type: "none" };

export function resolveStyle(
  el: Element,
  sheet: Rule[],
  ids: IdMap,
  c: StyleContext,
): ResolvedStyle {
  const skipped = new Set(c.skipped);
  const fill = layer(c, "fill", BLACK, ids, skipped);
  const stroke = layer(c, "stroke", NONE, ids, skipped);

  if (isSet(c["stroke-dasharray"])) skipped.add("dash");
  if (c["stroke-linecap"] && c["stroke-linecap"] !== "butt")
    skipped.add("linecap");
  if (c["stroke-linejoin"] && c["stroke-linejoin"] !== "miter")
    skipped.add("linecap");

  const width = parseFloat(c["stroke-width"] ?? "");

  return {
    fill,
    stroke,
    strokeWidth: Number.isFinite(width) && width >= 0 ? width : 1,
    fillRule: c["fill-rule"] === "evenodd" ? "evenodd" : "nonzero",
    opacity: c.opacity ?? 1,
    skipped: [...skipped],
  };
}
