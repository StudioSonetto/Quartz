export const EXTENSIONS: Record<AssetKind, string[]> = {
  image: [".png", ".jpg", ".jpeg", ".gif", ".webp"],
  video: [".mp4", ".webm", ".mov"],
  font: [".ttf", ".otf", ".woff", ".woff2"],
  model: [".fbx", ".glb", ".gltf", ".obj", ".stl"],
};

export function assetKind(name: string): AssetKind | undefined {
  const lower = name.toLowerCase();

  return (Object.keys(EXTENSIONS) as AssetKind[]).find((kind) =>
    EXTENSIONS[kind]!.some((ext) => lower.endsWith(ext)),
  );
}

export const TIME_STEP = 10;

export const EASING_NAMES = [
  "linear",
  "ease-in",
  "ease-out",
  "ease-in-out",
  "back-in",
  "back-out",
  "back-in-out",
  "circ-in",
  "circ-out",
  "circ-in-out",
  "anticipate",
  "spring",
] as const;

export type EasingName = (typeof EASING_NAMES)[number];

export const roundTime = (ms: number) => Math.round(ms / TIME_STEP) * TIME_STEP;

export const DEFAULT_STATE_EASING = "ease-out";

export const DEFAULT_HANDLER_DURATION = 400;

export interface MediaTiming {
  start: number;
  duration: number;
  loop: boolean;
  volume: number;
  muted: boolean;
}

export const MEDIA_DEFAULTS = {
  volume: 1,
  muted: false,
  loop: false,
  start: 0,
  duration: 0,
};

export function mediaSpan(timing: MediaTiming) {
  if (!(timing.duration > 0)) return undefined;

  return {
    end: roundTime(timing.start + timing.duration),
    loops: !!timing.loop,
  };
}

export const mediaFields = (field: string) => ({
  unkeyed: ["start", "duration"],
  clock: (data: Record<string, any>) =>
    assetKind(data[field] ?? "") === "video"
      ? mediaSpan(data as MediaTiming)
      : undefined,
});

export const EVENT_TRIGGERS = ["click", "hover", "key", "enter"] as const;

export const EVENT_ACTIONS = [
  "setState",
  "toggleState",
  "animate",
  "seek",
  "nextSlide",
  "prevSlide",
  "goToSlide",
] as const;
