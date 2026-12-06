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
] as const;

const hex2 = (n: number) =>
  Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0");

function parseColour(value: string): { hex: string; alpha: number } | null {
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

  const rgb = v.match(/^rgba?\(([^)]*)\)$/);

  if (!rgb) return null;

  const parts = rgb[1]!.split(/[\s,/]+/).filter(Boolean);
  const channel = (p: string) =>
    p.endsWith("%") ? (parseFloat(p) * 255) / 100 : parseFloat(p);
  const [r, g, b] = parts.slice(0, 3).map(channel);

  if ([r, g, b].some((n) => n === undefined || Number.isNaN(n))) return null;

  const a = parts[3];
  const alpha = a ? (a.endsWith("%") ? parseFloat(a) / 100 : parseFloat(a)) : 1;

  return { hex: `#${hex2(r!)}${hex2(g!)}${hex2(b!)}`, alpha };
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

// Precedence: style attribute > stylesheet (by rank, later wins) > attribute.
function declared(el: Element, prop: string, sheet: Rule[]) {
  const inline = parseDecls(el.getAttribute("style") ?? "")[prop];

  if (inline) return inline;

  let best: { rank: number; value: string } | null = null;

  for (const rule of sheet) {
    const value = rule.decls[prop];

    if (
      value &&
      (!best || rule.rank >= best.rank) &&
      matches(el, rule.selector)
    )
      best = { rank: rule.rank, value };
  }

  return best?.value ?? el.getAttribute(prop) ?? undefined;
}

type Computed = Record<(typeof INHERITED)[number], string | undefined> & {
  skipped: Set<SkipReason>;
};

export type StyleCache = WeakMap<Element, Computed>;

export const styleCache = (): StyleCache => new WeakMap();

function compute(
  el: Element,
  sheet: Rule[],
  cache: StyleCache,
): Computed {
  const hit = cache.get(el);

  if (hit) return hit;

  const parent =
    el.parentElement && el.localName !== "svg"
      ? compute(el.parentElement, sheet, cache)
      : null;
  const out = { skipped: new Set(parent?.skipped) } as Computed;

  for (const prop of INHERITED) {
    const own = declared(el, prop, sheet);

    out[prop] = own && own !== "inherit" ? own : parent?.[prop];
  }

  // Not inherited, but they change how every descendant draws.
  const opacity = declared(el, "opacity", sheet);

  if (opacity && parseFloat(opacity) < 1) out.skipped.add("opacity");
  if (isSet(declared(el, "filter", sheet))) out.skipped.add("filter");
  if (isSet(declared(el, "mask", sheet))) out.skipped.add("mask");
  if (isSet(declared(el, "clip-path", sheet))) out.skipped.add("clip");

  cache.set(el, out);

  return out;
}

const isSet = (v?: string) => !!v && v !== "none";

function firstStop(doc: Document, id: string, depth = 0): string | null {
  const gradient = [...doc.querySelectorAll("[id]")].find(
    (el) => el.getAttribute("id") === id,
  );

  if (!gradient) return null;

  const stop = gradient.querySelector("stop");

  if (stop)
    return (
      parseDecls(stop.getAttribute("style") ?? "")["stop-color"] ??
      stop.getAttribute("stop-color") ??
      "#000000"
    );

  // Gradients often borrow their stops from another through href.
  const href =
    gradient.getAttribute("href") ?? gradient.getAttribute("xlink:href");

  return href?.startsWith("#") && depth < 4
    ? firstStop(doc, href.slice(1), depth + 1)
    : null;
}

function paint(
  value: string | undefined,
  fallback: Paint,
  c: Computed,
  doc: Document,
  skipped: Set<SkipReason>,
): Paint {
  if (!value) return fallback;

  const v = value.trim();

  if (v === "none" || v === "transparent") return { type: "none" };

  const url = v.match(/^url\(\s*['"]?#([^'")]+)['"]?\s*\)/);

  if (url) {
    skipped.add("gradient");

    const stop = firstStop(doc, url[1]!);

    return stop ? paint(stop, { type: "none" }, c, doc, skipped) : fallback;
  }

  const colour = parseColour(
    v.toLowerCase() === "currentcolor" ? (c.color ?? "#000000") : v,
  );

  if (!colour) return fallback;
  if (colour.alpha < 1) skipped.add("opacity");

  return { type: "colour", value: colour.hex };
}

const BLACK: Paint = { type: "colour", value: "#000000" };
const NONE: Paint = { type: "none" };

export function resolveStyle(
  el: Element,
  sheet: Rule[],
  doc: Document,
  cache = styleCache(),
): ResolvedStyle {
  const c = compute(el, sheet, cache);
  const skipped = new Set(c.skipped);

  const fill = paint(c.fill, BLACK, c, doc, skipped);
  const stroke = paint(c.stroke, NONE, c, doc, skipped);

  for (const key of ["fill-opacity", "stroke-opacity"] as const)
    if (c[key] && parseFloat(c[key]) < 1) skipped.add("opacity");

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
    skipped: [...skipped],
  };
}
