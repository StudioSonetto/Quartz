import {
  IDENTITY,
  apply,
  ellipseToContours,
  isAxisAligned,
  meanScale,
  multiply,
  parseTransform,
  pathToContours,
  polyToContours,
  rectToContours,
  type Matrix,
} from "./svgGeometry";
import {
  resolveStyle,
  styleCache,
  styleSheet,
  type Paint,
  type Rule,
  type SkipReason,
} from "./svgStyle";

export type Box = { x: number; y: number; width: number; height: number };

export type PlanShape = {
  kind: "shape";
  name: string;
  shape: {
    kind: "path" | "rect" | "ellipse";
    fill: Paint;
    stroke: Paint;
    strokeWidth: number;
    radius: number;
  };
  path?: { contours: Contour[]; fillRule: FillRule };
  box: Box;
};

export type PlanGroup = {
  kind: "group";
  name: string;
  children: (PlanGroup | PlanShape)[];
};

export type ImportPlan = {
  root: PlanGroup;
  size: { width: number; height: number };
  converted: number;
  skipped: Partial<Record<SkipReason, number>>;
};

export const IMPORT_PROMPT_AT = 500;

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";

const GROUPS = new Set(["g", "svg", "a", "switch"]);
const SILENT = new Set([
  "defs",
  "symbol",
  "title",
  "desc",
  "metadata",
  "style",
  "linearGradient",
  "radialGradient",
  "clipPath",
  "mask",
  "pattern",
  "filter",
  "marker",
]);
const SKIPPED: Record<string, SkipReason> = {
  text: "text",
  image: "image",
  foreignObject: "other",
};

const UNITS: Record<string, number> = {
  "": 1,
  px: 1,
  mm: 3.7795,
  cm: 37.795,
  in: 96,
  pt: 1.3333,
  pc: 16,
};

const round = (n: number) => Math.round(n * 1000) / 1000;

export function parseSvg(
  text: string,
  parser: DOMParser = new DOMParser(),
): Document | null {
  const doc = parser.parseFromString(text, "image/svg+xml");

  if (doc.getElementsByTagName("parsererror").length) return null;

  return doc.documentElement?.localName === "svg" ? doc : null;
}

function length(value: string | null) {
  const match = value?.trim().match(/^([\d.eE+-]+)\s*([a-z]*)$/);
  const unit = match && UNITS[match[2]!];
  const n = match ? parseFloat(match[1]!) : NaN;

  return unit && Number.isFinite(n) && n > 0 ? n * unit : null;
}

const num = (el: Element, name: string) =>
  parseFloat(el.getAttribute(name) ?? "") || 0;

function viewport(svg: Element) {
  const vb = (svg.getAttribute("viewBox") ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const hasBox = vb.length === 4 && vb.every(Number.isFinite) && vb[2]! > 0;
  const [vx = 0, vy = 0, vw = 0, vh = 0] = hasBox ? vb : [];
  const width = length(svg.getAttribute("width")) ?? (hasBox ? vw : null);
  const height = length(svg.getAttribute("height")) ?? (hasBox ? vh : null);

  if (!hasBox) return { matrix: IDENTITY, width, height };

  const s = Math.min(width! / vw, height! / vh);
  const dx = (width! - vw * s) / 2 - vx * s;
  const dy = (height! - vh * s) / 2 - vy * s;

  return { matrix: [s, 0, 0, s, dx, dy] as Matrix, width, height };
}

const title = (tag: string) => tag.charAt(0).toUpperCase() + tag.slice(1);

function boxOf(m: Matrix, x: number, y: number, w: number, h: number): Box {
  const a = apply(m, { x, y });
  const b = apply(m, { x: x + w, y: y + h });

  return {
    x: round(Math.min(a.x, b.x)),
    y: round(Math.min(a.y, b.y)),
    width: round(Math.abs(b.x - a.x)),
    height: round(Math.abs(b.y - a.y)),
  };
}

export function svgToPlan(doc: Document, name: string): ImportPlan {
  const svg = doc.documentElement;
  const sheet: Rule[] = styleSheet(doc);
  const cache = styleCache();
  const skipped: Partial<Record<SkipReason, number>> = {};
  const count = (reason: SkipReason) =>
    (skipped[reason] = (skipped[reason] ?? 0) + 1);

  let converted = 0;

  const byId = (id: string) =>
    [...doc.querySelectorAll("[id]")].find(
      (el) => el.getAttribute("id") === id,
    );

  function shapeOf(el: Element, m: Matrix): PlanShape | null {
    const tag = el.localName;
    const aligned = isAxisAligned(m);
    let kind: PlanShape["shape"]["kind"] = "path";
    let contours: Contour[] = [];
    let box: Box | null = null;
    let radius = 0;

    if (tag === "path")
      contours = pathToContours(el.getAttribute("d") ?? "", m);
    else if (tag === "polygon" || tag === "polyline")
      contours = polyToContours(
        el.getAttribute("points") ?? "",
        tag === "polygon",
        m,
      );
    else if (tag === "line")
      contours = pathToContours(
        `M${num(el, "x1")} ${num(el, "y1")} L${num(el, "x2")} ${num(el, "y2")}`,
        m,
      );
    else if (tag === "rect") {
      const [x, y, w, h] = ["x", "y", "width", "height"].map((a) => num(el, a));
      const rx = num(el, "rx");
      const ry = num(el, "ry");

      if (w! <= 0 || h! <= 0) return null;

      if (aligned && (!rx || !ry || rx === ry)) {
        kind = "rect";
        box = boxOf(m, x!, y!, w!, h!);
        radius = round(
          Math.min(rx || ry, w! / 2, h! / 2) *
            Math.min(Math.abs(m[0]), Math.abs(m[3])),
        );
      } else contours = rectToContours(x!, y!, w!, h!, rx, ry, m);
    } else {
      const [cx, cy] = [num(el, "cx"), num(el, "cy")];
      const rx = tag === "circle" ? num(el, "r") : num(el, "rx");
      const ry = tag === "circle" ? rx : num(el, "ry");

      if (rx <= 0 || ry <= 0) return null;

      if (aligned) {
        kind = "ellipse";
        box = boxOf(m, cx - rx, cy - ry, rx * 2, ry * 2);
      } else contours = ellipseToContours(cx, cy, rx, ry, m);
    }

    const style = resolveStyle(el, sheet, doc, cache);
    let path: PlanShape["path"];

    if (kind === "path") {
      if (!contours.length) return null;

      const refit = refitContours(contours);
      const bounds = contoursBounds(refit.contours);

      box = {
        x: round(refit.dx),
        y: round(refit.dy),
        width: round(bounds.width),
        height: round(bounds.height),
      };
      path = { contours: refit.contours, fillRule: style.fillRule };
    }

    for (const reason of style.skipped) count(reason);
    converted++;

    return {
      kind: "shape",
      name: el.getAttribute("id") ?? title(tag),
      shape: {
        kind,
        fill: style.fill,
        stroke: style.stroke,
        strokeWidth: round(style.strokeWidth * meanScale(m)),
        radius,
      },
      ...(path ? { path } : {}),
      box: box!,
    };
  }

  // `expanding` holds the use targets being expanded, so a cycle stops.
  function visit(
    el: Element,
    m: Matrix,
    into: PlanGroup,
    expanding: Set<Element>,
  ) {
    if (el.namespaceURI !== SVG_NS) return;

    const tag = el.localName;

    if (SILENT.has(tag) && tag !== "symbol") return;
    if (SKIPPED[tag]) return void count(SKIPPED[tag]);

    const local = multiply(m, parseTransform(el.getAttribute("transform")));

    if (tag === "use") {
      const href =
        el.getAttribute("href") ?? el.getAttributeNS(XLINK_NS, "href");
      const target = href?.startsWith("#") ? byId(href.slice(1)) : undefined;

      if (!target || expanding.has(target)) return void count("other");

      const at = multiply(local, [1, 0, 0, 1, num(el, "x"), num(el, "y")]);
      const next = new Set(expanding).add(target);

      if (target.localName === "symbol") walk(target, at, into, next);
      else visit(target, at, into, next);

      return;
    }

    if (tag === "symbol") return;

    if (GROUPS.has(tag)) {
      const group: PlanGroup = {
        kind: "group",
        name: el.getAttribute("id") ?? "Group",
        children: [],
      };
      const inner =
        tag === "svg"
          ? multiply(local, [1, 0, 0, 1, num(el, "x"), num(el, "y")])
          : local;

      walk(el, inner, group, expanding);

      if (group.children.length) into.children.push(group);

      return;
    }

    if (
      ![
        "path",
        "polygon",
        "polyline",
        "line",
        "rect",
        "circle",
        "ellipse",
      ].includes(tag)
    )
      return void count("other");

    const shape = shapeOf(el, local);

    if (shape) into.children.push(shape);
  }

  function walk(
    el: Element,
    m: Matrix,
    into: PlanGroup,
    expanding: Set<Element>,
  ) {
    for (const child of el.children) visit(child, m, into, expanding);
  }

  const view = viewport(svg);
  const root: PlanGroup = { kind: "group", name, children: [] };

  walk(svg, view.matrix, root, new Set());

  return {
    root,
    size: {
      width: round(view.width ?? extent(root, "x", "width")),
      height: round(view.height ?? extent(root, "y", "height")),
    },
    converted,
    skipped,
  };
}

function extent(
  group: PlanGroup,
  at: "x" | "y",
  span: "width" | "height",
): number {
  return Math.max(
    0,
    ...group.children.map((c) =>
      c.kind === "group" ? extent(c, at, span) : c.box[at] + c.box[span],
    ),
  );
}

const LABELS: Record<SkipReason, [string, string]> = {
  gradient: ["gradient", "gradients"],
  text: ["text", "texts"],
  image: ["image", "images"],
  opacity: ["opacity", "opacity"],
  filter: ["filter", "filters"],
  mask: ["mask", "masks"],
  clip: ["clip path", "clip paths"],
  dash: ["dash", "dashes"],
  linecap: ["line cap", "line caps"],
  other: ["other", "other"],
};

const counted = (n: number, [one, many]: [string, string]) =>
  `${n} ${n === 1 ? one : many}`;

export function importSummary(plan: ImportPlan): string {
  const parts = [`Imported ${counted(plan.converted, ["shape", "shapes"])}`];

  for (const [reason, n] of Object.entries(plan.skipped)) {
    const label = counted(n!, LABELS[reason as SkipReason]);

    parts.push(
      reason === "gradient"
        ? `${label} became flat colour`
        : `${label} skipped`,
    );
  }

  return parts.join(" · ");
}
