export type ShapeKind = (typeof SHAPE_KINDS)[number] | "path";

const round = (n: number) => Math.round(n * 1000) / 1000;

type Corner = (typeof CORNERS)[number];

const arc = (r: number, x: number, y: number) =>
  r > 0 ? [`A ${round(r)} ${round(r)} 0 0 1 ${round(x)} ${round(y)}`] : [];

// Radii too large for a side shrink together, as CSS border-radius does, so a
// lone corner can reach the full side: a square with one corner is a quarter circle.
function rect(
  w: number,
  h: number,
  radius: number,
  corners: readonly Corner[],
) {
  const raw = CORNERS.map((c) =>
    corners.includes(c) ? Math.max(0, radius) : 0,
  );
  const fit = (side: number, a: number, b: number) =>
    a + b > 0 ? side / (a + b) : Infinity;
  const f = Math.min(
    1,
    fit(w, raw[0]!, raw[1]!),
    fit(w, raw[3]!, raw[2]!),
    fit(h, raw[0]!, raw[3]!),
    fit(h, raw[1]!, raw[2]!),
  );
  const [tl, tr, br, bl] = raw.map((r) => r * f) as [
    number,
    number,
    number,
    number,
  ];

  if (tl + tr + br + bl <= 0) return `M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z`;

  return [
    `M ${round(tl)} 0`,
    `L ${round(w - tr)} 0`,
    ...arc(tr, w, tr),
    `L ${w} ${round(h - br)}`,
    ...arc(br, w - br, h),
    `L ${round(bl)} ${h}`,
    ...arc(bl, 0, h - bl),
    `L 0 ${round(tl)}`,
    ...arc(tl, tl, 0),
    "Z",
  ].join(" ");
}

function ellipse(w: number, h: number) {
  const rx = round(w / 2);
  const ry = round(h / 2);

  return `M 0 ${ry} A ${rx} ${ry} 0 1 0 ${w} ${ry} A ${rx} ${ry} 0 1 0 0 ${ry} Z`;
}

function polygonPoints(w: number, h: number, sides: number) {
  const n = Math.min(64, Math.max(3, Math.floor(sides) || 3));
  const unit = Array.from({ length: n }, (_, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;

    return { x: Math.cos(angle), y: Math.sin(angle) };
  });

  const minX = Math.min(...unit.map((p) => p.x));
  const maxX = Math.max(...unit.map((p) => p.x));
  const minY = Math.min(...unit.map((p) => p.y));
  const maxY = Math.max(...unit.map((p) => p.y));

  return unit.map((p) => ({
    x: round(((p.x - minX) / (maxX - minX)) * w),
    y: round(((p.y - minY) / (maxY - minY)) * h),
  }));
}

function polygon(w: number, h: number, sides: number) {
  const points = polygonPoints(w, h, sides).map((p) => `${p.x} ${p.y}`);

  return `M ${points[0]} ${points
    .slice(1)
    .map((p) => `L ${p}`)
    .join(" ")} Z`;
}

export function parametricPath(
  kind: ShapeKind,
  width: number,
  height: number,
  radius: number,
  sides: number,
  corners: readonly Corner[] = CORNERS,
): string {
  if (kind === "path") return "";

  // A line is the one kind that stays drawable when an axis collapses.
  if (kind === "line")
    return width > 0 || height > 0 ? `M 0 0 L ${width} ${height}` : "";

  if (width <= 0 || height <= 0) return "";

  if (kind === "rect") return rect(width, height, radius, corners);
  if (kind === "ellipse") return ellipse(width, height);

  return polygon(width, height, sides);
}

export type Point = {
  x: number;
  y: number;
  in?: { x: number; y: number };
  out?: { x: number; y: number };
  mode: "corner" | "mirror" | "free";
};

const arm = (p: Point, key: "in" | "out") => ({
  x: p.x + (p[key]?.x ?? 0),
  y: p.y + (p[key]?.y ?? 0),
});

function segment(from: Point, to: Point) {
  if (!from.out && !to.in) return `L ${round(to.x)} ${round(to.y)}`;

  const c1 = arm(from, "out");
  const c2 = arm(to, "in");

  return `C ${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${round(to.x)} ${round(to.y)}`;
}

export function pointsToPath(points: Point[], closed: boolean): string {
  if (points.length < 2) return "";

  const first = points[0]!;
  const parts = [`M ${round(first.x)} ${round(first.y)}`];

  for (let i = 1; i < points.length; i++) {
    parts.push(segment(points[i - 1]!, points[i]!));
  }

  if (closed) {
    const last = points[points.length - 1]!;

    if (last.out || first.in) parts.push(segment(last, first));

    parts.push("Z");
  }

  return parts.join(" ");
}

export function pathBounds(points: Point[]) {
  if (!points.length) return { left: 0, top: 0, width: 0, height: 0 };

  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;

  for (const p of points) {
    for (const { x, y } of [p, arm(p, "in"), arm(p, "out")]) {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }

  return { left, top, width: right - left, height: bottom - top };
}

export function scalePoints(points: Point[], sx: number, sy: number): Point[] {
  const scaleArm = (a?: { x: number; y: number }) =>
    a ? { x: round(a.x * sx), y: round(a.y * sy) } : undefined;

  return points.map((p) => {
    const next: Point = {
      x: round(p.x * sx),
      y: round(p.y * sy),
      mode: p.mode,
    };

    if (p.in) next.in = scaleArm(p.in);
    if (p.out) next.out = scaleArm(p.out);

    return next;
  });
}

export function refitPoints(points: Point[]) {
  const { left, top } = pathBounds(points);

  if (!left && !top) return { points, dx: 0, dy: 0 };

  return {
    points: points.map((p) => ({
      ...p,
      x: round(p.x - left),
      y: round(p.y - top),
    })),
    dx: left,
    dy: top,
  };
}

export type Contour = { points: Point[]; closed: boolean };
export type FillRule = "nonzero" | "evenodd";
export type PathData = { contours: Contour[]; fillRule: FillRule };
export type PointKey = string;

export const pointKey = (contour: number, index: number): PointKey =>
  `${contour}:${index}`;

export function parseKey(key: PointKey) {
  const [contour, index] = key.split(":").map(Number);

  return { contour: contour!, index: index! };
}

export const contoursToPath = (contours: Contour[]) =>
  contours
    .map((c) => pointsToPath(c.points, c.closed))
    .filter(Boolean)
    .join(" ");

export const contoursBounds = (contours: Contour[]) =>
  pathBounds(contours.flatMap((c) => c.points));

export const scaleContours = (contours: Contour[], sx: number, sy: number) =>
  contours.map((c) => ({ ...c, points: scalePoints(c.points, sx, sy) }));

export function refitContours(contours: Contour[]) {
  const { left, top } = contoursBounds(contours);

  if (!left && !top) return { contours, dx: 0, dy: 0 };

  return {
    contours: contours.map((c) => ({
      ...c,
      points: c.points.map((p) => ({
        ...p,
        x: round(p.x - left),
        y: round(p.y - top),
      })),
    })),
    dx: left,
    dy: top,
  };
}

// An outline too small to draw is dropped, never merged into its neighbour.
export function removePoints(contours: Contour[], keys: Set<PointKey>) {
  return contours
    .map((c, ci) => ({
      ...c,
      points: c.points.filter((_, i) => !keys.has(pointKey(ci, i))),
    }))
    .filter((c) => c.points.length >= (c.closed ? 3 : 2));
}

type XY = { x: number; y: number };

function distToSegment(p: XY, a: XY, b: XY) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;

  if (!lengthSq) return Math.hypot(p.x - a.x, p.y - a.y);

  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq),
  );

  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export type SegmentHit = {
  contour: number;
  insertAt: number;
  a: Point;
  b: Point;
  dist: number;
};

// `p` is in projected space, so the caller's pixel threshold applies to `dist`.
export function nearestSegment(
  contours: Contour[],
  p: XY,
  project: (point: Point) => XY = (point) => point,
): SegmentHit | null {
  let best: SegmentHit | null = null;

  for (const [contour, { points, closed }] of contours.entries()) {
    const last = closed ? points.length : points.length - 1;

    for (let i = 0; i < last; i++) {
      const a = points[i]!;
      const b = points[(i + 1) % points.length]!;
      const dist = distToSegment(p, project(a), project(b));

      if (!best || dist < best.dist)
        best = { contour, insertAt: i + 1, a, b, dist };
    }
  }

  return best;
}

export function closeLast(data: PathData): PathData {
  const contours = data.contours.map((c, i, all) =>
    i === all.length - 1 ? { ...c, closed: true } : c,
  );
  const holes = contours.filter((c) => c.closed).length > 1;

  return {
    contours,
    fillRule: holes && data.fillRule === "nonzero" ? "evenodd" : data.fillRule,
  };
}
