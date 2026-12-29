import { clamp } from "@vueuse/core";

const blocked = ref(false);
export const clockMoves = ref(0);

export const followClock = () => void clockMoves.value++;

export function useMediaSound() {
  return { blocked: readonly(blocked), unblock: () => (blocked.value = false) };
}

export function useMediaClock(
  video: HTMLVideoElement,
  options: {
    timing: () => MediaTiming;
    audible: () => boolean;
    shown?: () => boolean;
    onLength?: (ms: number) => void;
    anim?: () => any;
    node?: () => string;
  },
) {
  const { playing, held, nodeTime, isCarried } = usePlayhead();
  const { carries } = useSlideGlide();
  const known = ref(0);
  let refused = false;
  // A video carried to another slide stops following the slide's clock.
  let free: string | undefined;
  let followed = clockMoves.value;

  const scope = effectScope();

  scope.run(() => {
    useEventListener(video, ["loadedmetadata", "durationchange"], () => {
      // Recorded WebM reports no length until it is seeked to the end.
      if (video.duration === Infinity) return (video.currentTime = 1e9);

      known.value = videoMs(video);

      if (known.value && known.value !== options.timing().duration)
        options.onLength?.(known.value);
    });
    useEventListener(video, "emptied", () => (known.value = 0));

    watchEffect(() => {
      const timing = options.timing();
      const duration = known.value || timing.duration;
      const anim = options.anim?.();
      const { at, running } = mediaTime(nodeTime(anim), {
        ...timing,
        duration,
      });
      const seconds = at / 1000;

      video.volume = clamp(timing.volume ?? 1, 0, 1);
      video.muted = !options.audible() || !!timing.muted || blocked.value;
      video.loop = !!timing.loop;

      const node = options.node?.();

      if (node && carries(node) && (free || !video.paused || video.ended)) {
        free = node;

        return;
      }
      if (free !== node || held.value || followed !== clockMoves.value)
        free = undefined;

      followed = clockMoves.value;

      if (options.shown?.() === false) {
        free = undefined;

        return video.pause();
      }

      if (free) {
        if (video.paused && !video.ended) video.play().catch(() => {});

        return;
      }

      if ((playing.value || isCarried(anim)) && running) {
        const off = Math.abs(video.currentTime - seconds);
        const drift = video.loop ? Math.min(off, duration / 1000 - off) : off;
        const ready = !video.seeking && video.readyState >= 3;

        if (ready && drift > 0.15) video.currentTime = seconds;

        if (video.paused && !refused)
          video.play().catch((error: DOMException) => {
            if (error.name === "AbortError") return;

            // Sound refused: retry muted. Anything else: wait for the next play.
            if (error.name === "NotAllowedError" && !video.muted)
              blocked.value = true;
            else refused = true;
          });

        return;
      }

      refused = false;
      video.pause();

      if (Math.abs(video.currentTime - seconds) > 0.001)
        video.currentTime = seconds;
    });
  });

  return () => {
    scope.stop();
    video.pause();
  };
}
