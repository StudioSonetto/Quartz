import {
  anticipate,
  backIn,
  backInOut,
  backOut,
  circIn,
  circInOut,
  circOut,
  cubicBezier,
  easeIn,
  easeInOut,
  easeOut,
  spring,
} from "motion";

export const stateEasing = (baseData: any, state: string): string | undefined =>
  baseData?.states?.[state]?.easing;

const EASINGS: Record<
  Exclude<EasingName, "linear" | "spring">,
  (t: number) => number
> = {
  "ease-in": easeIn,
  "ease-out": easeOut,
  "ease-in-out": easeInOut,
  "back-in": backIn,
  "back-out": backOut,
  "back-in-out": backInOut,
  "circ-in": circIn,
  "circ-out": circOut,
  "circ-in-out": circInOut,
  anticipate,
};

function bezierPoints(
  easing: string,
): [number, number, number, number] | undefined {
  const match = easing.match(/cubic-bezier\(([^)]+)\)/);

  if (!match) return undefined;

  const points = match[1]!.split(",").map((n) => Number(n.trim()));

  return points.length === 4 && points.every(Number.isFinite)
    ? (points as [number, number, number, number])
    : undefined;
}

const SPRING_BOUNCE = 0.25;

const springs = new Map<number, ReturnType<typeof spring>>();

function springAt(t: number, duration: number): number {
  if (duration <= 0) return t;

  let generator = springs.get(duration);

  if (!generator) {
    generator = spring({
      keyframes: [0, 1],
      duration,
      bounce: SPRING_BOUNCE,
    });

    springs.set(duration, generator);
  }

  return generator.next(t * duration).value;
}

export function ease(
  easing: string | undefined,
  t: number,
  duration = 0,
): number {
  if (!easing) return t;
  if (easing === "spring") return springAt(t, duration);

  const named = EASINGS[easing as keyof typeof EASINGS];

  if (named) return named(t);

  const points = bezierPoints(easing);

  return points ? cubicBezier(...points)(t) : t;
}

export function cssEasing(easing: string | undefined, duration: number) {
  const steps = 32;

  const points = Array.from({ length: steps + 1 }, (_, i) =>
    i === 0
      ? 0
      : i === steps
        ? 1
        : +ease(easing, i / steps, duration).toFixed(4),
  );

  return `linear(${points.join(", ")})`;
}

export function stateAt(keys: StateKey[] | undefined, time: number) {
  if (!keys?.length) return undefined;

  const sorted = [...keys].sort((a, b) => a.t - b.t);
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;

  if (time <= first.t)
    return { from: first.name, to: first.name, t: 1, span: 0 };
  if (time >= last.t) return { from: last.name, to: last.name, t: 1, span: 0 };

  for (let i = 1; i < sorted.length; i++) {
    const b = sorted[i]!;

    if (b.t < time) continue;

    const a = sorted[i - 1]!;
    const span = b.t - a.t;

    return {
      from: a.name,
      to: b.name,
      t: span <= 0 ? 1 : (time - a.t) / span,
      span,
      easing: b.easing,
    };
  }

  return { from: last.name, to: last.name, t: 1, span: 0 };
}

// The pose moved to covers the one moved from.
export function playingPoses(keys: StateKey[] | undefined, time: number) {
  const playing = stateAt(keys, time);
  const names = new Set([playing?.to, playing?.from]);

  return [...names].filter((name): name is string => !!name);
}

export function scheduledData(
  baseData: any,
  keys: StateKey[] | undefined,
  time: number,
  type: ComponentType,
  raw: Record<string, any>,
): Record<string, any> {
  const at = stateAt(keys, time);

  if (!at) return raw;

  const to = stateLook(type, raw, overridesFor(baseData, at.to, type));

  if (at.from === at.to || at.t >= 1) return to;

  const from = stateLook(type, raw, overridesFor(baseData, at.from, type));

  if (from === to) return to;

  const eased = at.from === ENTER_STATE ? at.from : at.to || at.from;

  return blendData(
    from,
    to,
    ease(at.easing ?? stateEasing(baseData, eased), at.t, at.span),
  );
}

export const drivenPaths = (
  anim: any,
  base: any,
  type: ComponentType,
): string[][] => [
  ...(anim.tracks ?? [])
    .filter((track: Track) => track.type === type)
    .map((track: Track) => track.path),
  ...(anim.stateKeys ?? []).flatMap(({ name }: StateKey) =>
    changedFields(type, overridesFor(base, name, type)).map((field) =>
      field.split("."),
    ),
  ),
];

export function animationDuration(data: any): number {
  return Math.max(0, ...keyTimes(data));
}

export function keyTimes(data: any): number[] {
  return [
    ...(data?.stateKeys ?? []),
    ...(data?.tracks ?? []).flatMap((track: Track) => track.keys),
  ].map((key) => key.t);
}

export const sortedKeyTimes = (data: any) =>
  [...new Set(keyTimes(data))].sort((a, b) => a - b);

type KeyRange = { first: number; last: number; span: number } | undefined;

const ranges = new WeakMap<object, KeyRange>();

export function keyRange(data: any): KeyRange {
  if (!data) return undefined;
  if (ranges.has(data)) return ranges.get(data);

  const { enter, ...rest } = readMoves(data.stateKeys);
  const looped = enter ? { ...data, stateKeys: writeMoves(rest) } : data;
  const times = keyTimes(looped);
  const first = Math.min(...times);
  const last = Math.max(...times);
  const range = last > first ? { first, last, span: last - first } : undefined;

  ranges.set(data, range);

  return range;
}

// An entrance plays once: later rounds of a loop hold where it arrived.
export function poseClock(
  keys: StateKey[] | undefined,
  time: number,
  looped: number,
) {
  if (looped === time) return time;

  const arrived = arrivalOf(readMoves(keys).enter);

  return time <= arrived ? time : Math.max(looped, arrived);
}

export function loopTime(data: any, time: number): number {
  const range = data?.loop ? keyRange(data) : undefined;

  if (!range || time <= range.last) return time;

  const cycle = Math.floor((time - range.first) / range.span);
  const along = (time - range.first) % range.span;

  return data.loop === "mirror" && cycle % 2
    ? range.last - along
    : range.first + along;
}
