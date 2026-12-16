export interface SnapLine {
  axis: "x" | "y";
  pos: number;
  from?: number;
  to?: number;
}

export const linePosition = ({ axis, pos }: SnapLine, canvas: Size) =>
  axis === "x"
    ? { left: `${(pos / canvas.width) * 100}%` }
    : { top: `${(pos / canvas.height) * 100}%` };

export function relatedIds(
  nodes: { id: string; path: string }[],
  movingIds: string[],
): Set<string> {
  const moving = new Set(movingIds);
  const movingPaths = nodes.filter((n) => moving.has(n.id)).map((n) => n.path);
  const out = new Set<string>();

  for (const n of nodes) {
    const related = movingPaths.some(
      (mp) =>
        isSelfOrDescendantPath(n.path, mp) || isDescendantPath(mp, n.path),
    );

    if (related) out.add(n.id);
  }

  return out;
}

export function snapCandidates(others: Rect[], canvas: Size): SnapLine[] {
  const lines: SnapLine[] = [
    { axis: "x", pos: 0 },
    { axis: "x", pos: canvas.width / 2 },
    { axis: "x", pos: canvas.width },
    { axis: "y", pos: 0 },
    { axis: "y", pos: canvas.height / 2 },
    { axis: "y", pos: canvas.height },
  ];
  for (const b of others) {
    const yFrom = b.top;
    const yTo = b.top + b.height;
    const xFrom = b.left;
    const xTo = b.left + b.width;
    lines.push(
      { axis: "x", pos: b.left, from: yFrom, to: yTo },
      { axis: "x", pos: b.left + b.width / 2, from: yFrom, to: yTo },
      { axis: "x", pos: b.left + b.width, from: yFrom, to: yTo },
      { axis: "y", pos: b.top, from: xFrom, to: xTo },
      { axis: "y", pos: b.top + b.height / 2, from: xFrom, to: xTo },
      { axis: "y", pos: b.top + b.height, from: xFrom, to: xTo },
    );
  }
  return lines;
}

export function snapValue(
  value: number,
  axis: "x" | "y",
  candidates: SnapLine[],
  threshold: number,
): { value: number; line: SnapLine | null } {
  let best: { delta: number; line: SnapLine } | null = null;

  for (const line of candidates) {
    if (line.axis !== axis) continue;

    const delta = line.pos - value;

    if (
      Math.abs(delta) < threshold &&
      (!best || Math.abs(delta) < Math.abs(best.delta))
    )
      best = { delta, line };
  }

  return { value: value + (best?.delta ?? 0), line: best?.line ?? null };
}

export function extendLine(
  line: SnapLine,
  axis: "x" | "y",
  box: Rect,
): SnapLine {
  if (line.from == null || line.to == null) return line;

  const start = axis === "x" ? box.top : box.left;
  const end = start + (axis === "x" ? box.height : box.width);

  return {
    ...line,
    from: Math.min(line.from, start),
    to: Math.max(line.to, end),
  };
}

export function resolveSnap(
  box: Rect,
  candidates: SnapLine[],
  threshold: number,
): { left: number; top: number; matched: SnapLine[] } {
  const matched: SnapLine[] = [];

  const probe = (axis: "x" | "y") => {
    const start = axis === "x" ? box.left : box.top;
    const size = axis === "x" ? box.width : box.height;
    const points = [start, start + size / 2, start + size];

    let best: { delta: number; line: SnapLine } | null = null;

    for (const line of candidates) {
      if (line.axis !== axis) continue;

      for (const p of points) {
        const delta = line.pos - p;

        if (Math.abs(delta) < threshold) {
          if (!best || Math.abs(delta) < Math.abs(best.delta))
            best = { delta, line };
        }
      }
    }

    return best;
  };

  const segment = (line: SnapLine, axis: "x" | "y") =>
    extendLine(line, axis, box);

  const bx = probe("x");
  const by = probe("y");

  if (bx) matched.push(segment(bx.line, "x"));
  if (by) matched.push(segment(by.line, "y"));

  return {
    left: box.left + (bx?.delta ?? 0),
    top: box.top + (by?.delta ?? 0),
    matched,
  };
}

export interface GapPair {
  a: Rect;
  b: Rect;
  gap: number;
}

export interface GapMark {
  axis: "x" | "y";
  from: number;
  to: number;
  at: number;
}

export interface GapSnap {
  delta: number;
  marks: GapMark[];
}

const GAP_TOLERANCE = 0.5;

function span(box: Rect, axis: "x" | "y") {
  const start = axis === "x" ? box.left : box.top;
  const size = axis === "x" ? box.width : box.height;

  return { start, end: start + size, size };
}

function overlap(
  a: { start: number; end: number },
  b: { start: number; end: number },
) {
  const start = Math.max(a.start, b.start);
  const end = Math.min(a.end, b.end);

  return end - start > GAP_TOLERANCE ? { start, end } : null;
}

function sharedBand(a: Rect, b: Rect, axis: "x" | "y") {
  const cross = axis === "x" ? "y" : "x";

  return overlap(span(a, cross), span(b, cross));
}

function intrudes(box: Rect, from: number, to: number, axis: "x" | "y") {
  const { start, end } = span(box, axis);
  const inside = (v: number) =>
    v > from + GAP_TOLERANCE && v < to - GAP_TOLERANCE;
  const between = start >= from - GAP_TOLERANCE && end <= to + GAP_TOLERANCE;

  return between || inside(start) || inside(end);
}

function gapBlocked(
  others: Rect[],
  a: Rect,
  b: Rect,
  from: number,
  to: number,
  axis: "x" | "y",
) {
  const cross = axis === "x" ? "y" : "x";
  const band = sharedBand(a, b, axis);

  return (
    !band ||
    others.some(
      (c) =>
        c !== a &&
        c !== b &&
        overlap(span(c, cross), band) &&
        intrudes(c, from, to, axis),
    )
  );
}

export function gapPairs(others: Rect[], axis: "x" | "y"): GapPair[] {
  const pairs: GapPair[] = [];

  for (const a of others) {
    for (const b of others) {
      const from = span(a, axis).end;
      const to = span(b, axis).start;
      const gap = to - from;

      if (gap <= GAP_TOLERANCE) continue;

      if (!gapBlocked(others, a, b, from, to, axis)) pairs.push({ a, b, gap });
    }
  }

  return pairs;
}

export function gapSnap(
  box: Rect,
  pairs: GapPair[],
  axis: "x" | "y",
  threshold: number,
  others: Rect[],
): GapSnap | null {
  const { start, size } = span(box, axis);
  let best: GapSnap | null = null;

  const mark = (a: Rect, b: Rect, from: number, to: number): GapMark => {
    const band = sharedBand(a, b, axis)!;

    return { axis, from, to, at: (band.start + band.end) / 2 };
  };

  const consider = (
    target: number,
    near: { box: Rect; from: number; to: number }[],
    reference: GapMark[] = [],
  ) => {
    const delta = target - start;

    if (Math.abs(delta) >= threshold) return;
    if (best && Math.abs(delta) >= Math.abs(best.delta)) return;
    if (near.some((n) => gapBlocked(others, n.box, box, n.from, n.to, axis)))
      return;

    const marks = near.map((n) => mark(n.box, box, n.from, n.to));

    best = { delta, marks: [...reference, ...marks] };
  };

  for (const { a, b, gap } of pairs) {
    if (!sharedBand(a, box, axis) || !sharedBand(b, box, axis)) continue;

    const sa = span(a, axis);
    const sb = span(b, axis);
    const reference = [mark(a, b, sa.end, sb.start)];

    consider(
      sb.end + gap,
      [{ box: b, from: sb.end, to: sb.end + gap }],
      reference,
    );

    consider(
      sa.start - gap - size,
      [{ box: a, from: sa.start - gap, to: sa.start }],
      reference,
    );

    if (gap - size <= GAP_TOLERANCE) continue;

    const space = (gap - size) / 2;

    consider(sa.end + space, [
      { box: a, from: sa.end, to: sa.end + space },
      { box: b, from: sb.start - space, to: sb.start },
    ]);
  }

  return best;
}

export function resolveSpacedSnap(
  box: Rect,
  candidates: SnapLine[],
  pairs: Record<"x" | "y", GapPair[]>,
  threshold: number,
  others: Rect[],
): { left: number; top: number; matched: SnapLine[]; gaps: GapMark[] } {
  const edge = resolveSnap(box, candidates, threshold);

  const snapAxis = (axis: "x" | "y", cross: number) => {
    const side = axis === "x" ? "left" : "top";
    const moved = { ...box, [axis === "x" ? "top" : "left"]: cross };
    const gap = gapSnap(moved, pairs[axis], axis, threshold, others);
    const lines = edge.matched.filter((line) => line.axis === axis);
    const distance = Math.abs(edge[side] - box[side]);

    if (
      !gap ||
      (lines.length && Math.abs(gap.delta) >= distance - GAP_TOLERANCE)
    )
      return { at: edge[side], lines, marks: [] };

    return { at: box[side] + gap.delta, lines: [], marks: gap.marks };
  };

  const y = snapAxis("y", snapAxis("x", edge.top).at);
  const x = snapAxis("x", y.at);

  return {
    left: x.at,
    top: y.at,
    matched: [...x.lines, ...y.lines],
    gaps: [...x.marks, ...y.marks],
  };
}
