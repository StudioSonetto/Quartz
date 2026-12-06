import svgpath from "svgpath";

/** SVG's [a b c d e f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = [number, number, number, number, number, number];

type XY = { x: number; y: number };

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply(m: Matrix, n: Matrix): Matrix {
  const [a, b, c, d, e, f] = m;
  const [A, B, C, D, E, F] = n;

  return [
    a * A + c * B,
    b * A + d * B,
    a * C + c * D,
    b * C + d * D,
    a * E + c * F + e,
    b * E + d * F + f,
  ];
}

export const apply = ([a, b, c, d, e, f]: Matrix, p: XY): XY => ({
  x: a * p.x + c * p.y + e,
  y: b * p.x + d * p.y + f,
});

export const isAxisAligned = (m: Matrix) => m[1] === 0 && m[2] === 0;

export const meanScale = ([a, b, c, d]: Matrix) =>
  Math.sqrt(Math.abs(a * d - b * c));

const rad = (deg: number) => (deg * Math.PI) / 180;

function single(name: string, v: number[]): Matrix {
  switch (name) {
    case "matrix":
      return v.length === 6 ? (v as Matrix) : IDENTITY;
    case "translate":
      return [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0];
    case "scale":
      return [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
    case "rotate": {
      const t = rad(v[0] ?? 0);
      const r: Matrix = [
        Math.cos(t),
        Math.sin(t),
        -Math.sin(t),
        Math.cos(t),
        0,
        0,
      ];
      const [cx = 0, cy = 0] = v.slice(1);

      if (!cx && !cy) return r;

      return multiply(multiply([1, 0, 0, 1, cx, cy], r), [
        1,
        0,
        0,
        1,
        -cx,
        -cy,
      ]);
    }
    case "skewX":
      return [1, 0, Math.tan(rad(v[0] ?? 0)), 1, 0, 0];
    case "skewY":
      return [1, Math.tan(rad(v[0] ?? 0)), 0, 1, 0, 0];
    default:
      return IDENTITY;
  }
}

export function parseTransform(value: string | null): Matrix {
  let m = IDENTITY;

  for (const [, name, args] of (value ?? "").matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = args!
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);

    m = multiply(m, single(name!, v));
  }

  return m;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

type Raw = XY & { inAbs?: XY; outAbs?: XY };

const same = (a: XY, b: XY) =>
  Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;

function arm(p: XY, abs?: XY) {
  if (!abs || same(p, abs)) return undefined;

  return { x: round(abs.x - p.x), y: round(abs.y - p.y) };
}

function finish(raw: Raw[], closed: boolean): Contour | null {
  if (closed && raw.length > 1 && same(raw[0]!, raw[raw.length - 1]!)) {
    raw[0]!.inAbs = raw.pop()!.inAbs;
  }

  if (raw.length < 2) return null;

  return {
    closed,
    points: raw.map((r) => {
      const p: Point = { x: round(r.x), y: round(r.y), mode: "corner" };
      const inArm = arm(r, r.inAbs);
      const outArm = arm(r, r.outAbs);

      if (inArm) p.in = inArm;
      if (outArm) p.out = outArm;
      if (inArm || outArm) p.mode = "free";

      return p;
    }),
  };
}

export function pathToContours(d: string, m: Matrix): Contour[] {
  const contours: Contour[] = [];
  const segments = svgpath(d).abs().unarc().unshort().segments;

  let raw: Raw[] = [];
  let closed = false;
  let cur: XY = { x: 0, y: 0 };
  let start: XY = { x: 0, y: 0 };

  const flush = () => {
    const done = finish(raw, closed);

    if (done) contours.push(done);
    raw = [];
    closed = false;
  };

  const begin = () => {
    if (!closed && raw.length) return;

    flush();
    raw.push(apply(m, cur));
  };

  const lineTo = (to: XY) => {
    begin();
    raw.push(apply(m, to));
    cur = to;
  };

  for (const seg of segments) {
    const [cmd, ...n] = seg as [string, ...number[]];

    switch (cmd) {
      case "M":
        flush();
        cur = start = { x: n[0]!, y: n[1]! };
        raw.push(apply(m, cur));
        break;
      case "L":
        lineTo({ x: n[0]!, y: n[1]! });
        break;
      case "H":
        lineTo({ x: n[0]!, y: cur.y });
        break;
      case "V":
        lineTo({ x: cur.x, y: n[0]! });
        break;
      case "C":
      case "Q": {
        const [c1, c2, to] =
          cmd === "C"
            ? [
                { x: n[0]!, y: n[1]! },
                { x: n[2]!, y: n[3]! },
                { x: n[4]!, y: n[5]! },
              ]
            : quadToCubic(cur, { x: n[0]!, y: n[1]! }, { x: n[2]!, y: n[3]! });

        begin();
        raw[raw.length - 1]!.outAbs = apply(m, c1);
        raw.push({ ...apply(m, to), inAbs: apply(m, c2) });
        cur = to;
        break;
      }
      case "Z":
      case "z":
        closed = true;
        cur = start;
        break;
    }
  }

  flush();

  return contours;
}

function quadToCubic(p0: XY, q: XY, to: XY): [XY, XY, XY] {
  return [
    { x: p0.x + (2 / 3) * (q.x - p0.x), y: p0.y + (2 / 3) * (q.y - p0.y) },
    { x: to.x + (2 / 3) * (q.x - to.x), y: to.y + (2 / 3) * (q.y - to.y) },
    to,
  ];
}

export function polyToContours(
  points: string,
  closed: boolean,
  m: Matrix,
): Contour[] {
  const n = points
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  const pairs: string[] = [];

  for (let i = 0; i + 1 < n.length; i += 2) pairs.push(`${n[i]} ${n[i + 1]}`);

  if (pairs.length < 2) return [];

  return pathToContours(`M${pairs.join(" L")}${closed ? " Z" : ""}`, m);
}

export function ellipseToContours(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  m: Matrix,
): Contour[] {
  if (rx <= 0 || ry <= 0) return [];

  const arc = (x: number, y: number) => `A${rx} ${ry} 0 0 1 ${x} ${y}`;
  const d = [
    `M${cx + rx} ${cy}`,
    arc(cx, cy + ry),
    arc(cx - rx, cy),
    arc(cx, cy - ry),
    arc(cx + rx, cy),
    "Z",
  ];

  return pathToContours(d.join(" "), m);
}

export function rectToContours(
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
  ry: number,
  m: Matrix,
): Contour[] {
  if (w <= 0 || h <= 0) return [];

  const r = Math.min(rx || ry, w / 2);
  const s = Math.min(ry || rx, h / 2);

  if (r <= 0 || s <= 0)
    return pathToContours(`M${x} ${y} H${x + w} V${y + h} H${x} Z`, m);

  const arc = (ax: number, ay: number) => `A${r} ${s} 0 0 1 ${ax} ${ay}`;
  const d = [
    `M${x + r} ${y}`,
    `H${x + w - r}`,
    arc(x + w, y + s),
    `V${y + h - s}`,
    arc(x + w - r, y + h),
    `H${x + r}`,
    arc(x, y + h - s),
    `V${y + s}`,
    arc(x + r, y),
    "Z",
  ];

  return pathToContours(d.join(" "), m);
}
