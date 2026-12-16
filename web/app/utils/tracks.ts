export function placeKey<K extends { t: number }>(
  keys: K[] | undefined,
  key: K,
): K[] {
  return [...(keys ?? []).filter((k) => k.t !== key.t), key].sort(
    (a, b) => a.t - b.t,
  );
}

export function moveKey<K extends { t: number }>(
  keys: K[] | undefined,
  from: number,
  to: number,
): K[] {
  const key = keys?.find((k) => k.t === from);

  if (!key || from === to) return keys ?? [];

  return placeKey(
    keys!.filter((k) => k.t !== from),
    { ...key, t: to },
  );
}

export function setEasingAt<K extends { t: number; easing?: string }>(
  keys: K[] | undefined,
  t: number,
  easing: string | undefined,
): K[] {
  const key = keys?.find((k) => k.t === t);

  return key ? placeKey(keys, { ...key, easing }) : (keys ?? []);
}

export function valueAt(
  keys: TrackKey[],
  time: number,
): number | string | undefined {
  if (!keys.length) return undefined;

  const first = keys[0]!;
  const last = keys[keys.length - 1]!;

  if (time <= first.t) return first.value;
  if (time >= last.t) return last.value;

  for (let i = 1; i < keys.length; i++) {
    const b = keys[i]!;

    if (b.t < time) continue;

    const a = keys[i - 1]!;
    const span = b.t - a.t;

    return span <= 0
      ? b.value
      : blendValue(a.value, b.value, ease(b.easing, (time - a.t) / span, span));
  }

  return last.value;
}

export function findTrack(
  tracks: Track[] | undefined,
  type: ComponentType,
  path: string[],
): Track | undefined {
  return tracks?.find(
    (track) =>
      track.type === type &&
      track.path.length === path.length &&
      track.path.every((key, i) => key === path[i]),
  );
}

export function upsertKey(
  tracks: Track[] | undefined,
  type: ComponentType,
  path: string[],
  t: number,
  value: number | string,
): Track[] {
  const existing = findTrack(tracks, type, path);

  // Re-keying a value must not drop the key's easing.
  const prior = existing?.keys.find((key) => key.t === t);
  const keys = placeKey(existing?.keys, { ...prior, t, value });

  const next: Track = { ...(existing ?? { type, path }), keys };

  return existing
    ? (tracks ?? []).map((track) => (track === existing ? next : track))
    : [...(tracks ?? []), next];
}

export function sampleTracks(
  tracks: Track[] | undefined,
  time: number,
  type: ComponentType,
  data: Record<string, any>,
): Record<string, any> {
  if (!tracks?.length) return data;

  let out = data;

  for (const track of tracks) {
    if (track.type !== type) continue;

    const value = valueAt(track.keys, time);

    if (value !== undefined) out = setNested(out, track.path, value);
  }

  return out;
}

export function removeKey(
  tracks: Track[] | undefined,
  type: ComponentType,
  path: string[],
  t: number,
): Track[] {
  const existing = findTrack(tracks, type, path);

  if (!existing) return tracks ?? [];

  const keys = existing.keys.filter((key) => key.t !== t);

  return keys.length
    ? (tracks ?? []).map((track) =>
        track === existing ? { ...existing, keys } : track,
      )
    : (tracks ?? []).filter((track) => track !== existing);
}

function editTrackKeys(
  tracks: Track[] | undefined,
  type: ComponentType,
  path: string[],
  edit: (keys: TrackKey[]) => TrackKey[],
): Track[] {
  const existing = findTrack(tracks, type, path);

  if (!existing) return tracks ?? [];

  return tracks!.map((track) =>
    track === existing ? { ...track, keys: edit(track.keys) } : track,
  );
}

export function moveTrackKey(
  tracks: Track[] | undefined,
  type: ComponentType,
  path: string[],
  from: number,
  to: number,
): Track[] {
  return editTrackKeys(tracks, type, path, (keys) => moveKey(keys, from, to));
}

export function setKeyEasing(
  tracks: Track[] | undefined,
  type: ComponentType,
  path: string[],
  t: number,
  easing: string | undefined,
): Track[] {
  return editTrackKeys(tracks, type, path, (keys) =>
    setEasingAt(keys, t, easing),
  );
}

export function changedPaths(a: any, b: any, path: string[] = []): string[][] {
  if (a === b) return [];

  if (isPlainObject(a) && isPlainObject(b))
    return Object.keys(b).flatMap((k) =>
      changedPaths(a[k], b[k], [...path, k]),
    );

  return [path];
}

export function keyedPaths(
  type: ComponentType,
  before: any,
  after: any,
): string[][] {
  const unkeyed = getComponentType(type)?.unkeyed ?? [];

  return changedPaths(before, after).filter(
    (path) => !unkeyed.includes(path[0]!),
  );
}

export type ShownComponent = ComponentModel & { shown?: Record<string, any> };

type TrackEdit = {
  tracks: Track[];
  type: ComponentType;
  stored: any;
  before: any;
  after: any;
  t: number;
  whole?: boolean;
};

function kindSwaps(type: ComponentType, edited: string[][]) {
  const kinds = getComponentType(type)?.kinds ?? [];
  const parents = edited
    .filter((path) => kinds.includes(path.at(-1)!))
    .map((path) => path.slice(0, -1));

  return (path: string[]) =>
    parents.some((parent) => parent.every((key, i) => path[i] === key));
}

export function splitEdit({
  tracks,
  type,
  stored,
  before,
  after,
  t,
  whole,
}: TrackEdit) {
  const edited = keyedPaths(type, before, after);
  const isSwapped = kindSwaps(type, edited);

  for (const path of edited) {
    const value = at(after, path);
    const prior = at(before, path);
    const track = findTrack(tracks, type, path);

    if (!isBlendable(value)) continue;
    if (!track && (whole || isSwapped(path) || !isBlendable(prior))) continue;
    if (track?.keys.some((k) => k.t === t && k.value === value)) continue;

    // One key alone would hold, so the first also keys where it came from.
    if (!track && t) tracks = upsertKey(tracks, type, path, 0, prior);

    tracks = upsertKey(tracks, type, path, t, value);
  }

  let data = after;

  for (const { type: on, path } of tracks) {
    if (on !== type || !isBlendable(at(data, path))) continue;

    const own = at(stored, path);
    const kept = at(after, path) === at(before, path) && isBlendable(own);

    if (isSwapped(path) && !kept) continue;

    const moved = at(after, path) - at(before, path);

    data = setNested(
      data,
      path,
      whole && typeof own === "number" && moved ? own + moved : own,
    );
  }

  return { tracks, data };
}

export type TimeView = { start: number; span: number };

export function timeAtPointer(
  box: DOMRect,
  clientX: number,
  view: TimeView,
): number {
  const ratio = Math.min(Math.max((clientX - box.left) / box.width, 0), 1);

  return roundTime(view.start + ratio * view.span);
}

export const toSeconds = (ms: number) => (ms / 1000).toFixed(2);

export const formatSeconds = (ms: number) => `${toSeconds(ms)}s`;

export function snapTime(t: number, targets: number[], within: number) {
  const nearest = targets.reduce(
    (best, target) =>
      Math.abs(target - t) < Math.abs(best - t) ? target : best,
    Infinity,
  );

  return Math.abs(nearest - t) <= within ? nearest : t;
}

export const timePercent = (t: number, view: TimeView) =>
  `${((t - view.start) / view.span) * 100}%`;

export const inView = (t: number, view: TimeView) =>
  t >= view.start && t <= view.start + view.span;

function ticksIn(view: TimeView, step: number) {
  const first = Math.ceil(view.start / step) * step;

  return Array.from(
    { length: Math.floor((view.start + view.span - first) / step) + 1 },
    (_, i) => first + i * step,
  );
}

export function rulerTicks(view: TimeView) {
  const rough = view.span / 6;
  const power = 10 ** Math.floor(Math.log10(rough));
  const n = [1, 2, 5, 10].find((n) => n * power >= rough)!;
  const major = n * power;

  return {
    major: ticksIn(view, major),
    minor: ticksIn(view, major / (n === 5 ? 5 : 4)),
  };
}

export function spanStyle(from: number, to: number, view: TimeView) {
  const left = Math.max(from, view.start);
  const right = Math.min(to, view.start + view.span);

  if (right <= left) return undefined;

  return {
    left: timePercent(left, view),
    width: `${((right - left) / view.span) * 100}%`,
  };
}
