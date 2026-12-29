import { clamp } from "@vueuse/core";
import { animate } from "motion";
import type { AnimationPlaybackControls } from "motion";

const MIN_SPAN = 500;
const DEFAULT_SPAN = 5000;

const time = ref(0);
const playing = ref(false);
const held = ref(false);
const end = ref(0);
const canPlay = ref(false);
const endless = ref(false);
const resting = ref(false);
const view = reactive<TimeView>({ start: 0, span: DEFAULT_SPAN });

const duration = computed(() =>
  canPlay.value ? Math.max(end.value, view.start + view.span) : 0,
);

const limit = computed(() => Math.max(end.value, DEFAULT_SPAN) * 2);

const clampSpan = (span: number) => clamp(span, MIN_SPAN, limit.value);

const clampStart = (start: number, span: number) =>
  Math.max(Math.min(start, limit.value - span), 0);

let editors = 0;

let glider: AnimationPlaybackControls | undefined;

function setView(start: number, span: number) {
  glider?.stop();
  view.start = start;
  view.span = span;
}

// Animates a number and copies it in, never motion animating `view` itself.
function glide(start: number, span: number) {
  const from = { ...view };

  glider?.stop();
  glider = animate(0, 1, {
    duration: 0.2,
    ease: "easeOut",
    onUpdate: (p) => {
      view.start = from.start + (start - from.start) * p;
      view.span = from.span + (span - from.span) * p;
    },
  });
}

const moveTo = (start: number) =>
  setView(clampStart(start, view.span), view.span);

const resize = (span: number) => setView(view.start, clampSpan(span));

function zoom(delta: number, at: number, smooth = false) {
  const span = clampSpan(view.span * Math.exp(delta / 500));
  const start = clampStart(at - ((at - view.start) / view.span) * span, span);

  (smooth ? glide : setView)(start, span);
}

const pan = (by: number) => moveTo(view.start + by);

const fitSpan = computed(() => Math.max(end.value * 1.1, DEFAULT_SPAN));

const fit = () => glide(0, fitSpan.value);

const playable = computed(() => end.value > 0);

let frame = 0;

const carried = shallowRef(new Map<object, number>());
const carriedNow = ref(0);
let carrying = 0;

const isCarried = (anim: any) => carried.value.has(toRaw(anim));

const rawTime = (anim?: any) =>
  isCarried(anim)
    ? carriedNow.value - carried.value.get(toRaw(anim))!
    : time.value;

function dropLoops() {
  cancelAnimationFrame(carrying);

  if (carried.value.size) carried.value = new Map();
}

function carryLoops(pairs: LoopingPair[]) {
  const at = performance.now();
  const loops = pairs
    .filter(({ was }) => playing.value || isCarried(was))
    .map(({ was, anim }) => [toRaw(anim), at - rawTime(was)] as const);

  dropLoops();

  if (!loops.length) return;

  carriedNow.value = at;
  carried.value = new Map(loops);

  carrying = requestAnimationFrame(function tick(now) {
    carriedNow.value = Math.max(at, now);
    carrying = requestAnimationFrame(tick);
  });
}

function stop() {
  cancelAnimationFrame(frame);
  playing.value = false;
  held.value = false;
}

function pause() {
  if (!playing.value) return;

  stop();
  dropLoops();
  time.value = roundTime(time.value);
  held.value = true;
}

function play() {
  if (playing.value || !playable.value) return;

  resting.value = false;

  if (endless.value ? time.value === end.value : time.value >= end.value)
    time.value = 0;

  const startedAt = performance.now() - time.value;

  playing.value = true;
  held.value = false;

  frame = requestAnimationFrame(function tick(now) {
    const t = now - startedAt;

    if (t >= end.value && !endless.value) return seek(end.value);

    time.value = t;
    frame = requestAnimationFrame(tick);
  });
}

function seek(to: number, hold = false) {
  stop();
  dropLoops();
  const last = endless.value ? Infinity : duration.value;

  time.value = canPlay.value ? Math.min(Math.max(to, 0), last) : 0;
  held.value = hold && canPlay.value;

  if (canPlay.value) resting.value = false;
}

function reset() {
  stop();
  time.value = 0;
  resting.value = editors > 0;
}

function restByDefault(on: boolean) {
  editors = Math.max(0, editors + (on ? 1 : -1));
  resting.value = editors > 0;
}

const nodeTime = (anim?: any) =>
  playing.value || held.value || isCarried(anim)
    ? loopTime(anim, rawTime(anim))
    : time.value;

const poseTime = (anim?: any) =>
  poseClock(anim?.stateKeys, rawTime(anim), nodeTime(anim));

const sampleAt = (anim: any, type: ComponentType, data: Record<string, any>) =>
  !resting.value && anim?.tracks?.some((track: Track) => track.type === type)
    ? sampleTracks(anim.tracks, nodeTime(anim), type, data)
    : data;

function keyTime(anim?: any) {
  if (resting.value) return undefined;

  const t = nodeTime(anim);

  if (playing.value) return roundTime(t);

  return Math.round(t > (held.value ? end : duration).value ? end.value : t);
}

function setLength(ms: number, hasKeys: boolean, loops = false) {
  end.value = ms;
  canPlay.value = hasKeys;
  endless.value = loops;

  if (!hasKeys && editors) reset();
}

export function usePlayhead() {
  return {
    time,
    playing,
    held: readonly(held),
    end: readonly(end),
    endless: readonly(endless),
    resting: readonly(resting),
    restByDefault,
    duration,
    view: readonly(view),
    limit,
    fitSpan,
    canPlay,
    playable,
    nodeTime,
    poseTime,
    keyTime,
    sampleAt,
    setLength,
    zoom,
    pan,
    moveTo,
    resize,
    fit,
    play,
    pause,
    seek,
    carryLoops,
    isCarried,
    reset,
  };
}
