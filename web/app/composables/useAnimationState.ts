import { animate } from "motion";
import type { AnimationPlaybackControls } from "motion";

type Transition = { from: string; to: string; t: number };

const PREVIEW_DURATION = 200;

const active = reactive(new Map<string, string>());

const transitions = reactive(new Map<string, Transition>());
const running = new Map<string, AnimationPlaybackControls>();

function halt(nodeId: string) {
  running.get(nodeId)?.stop();
  running.delete(nodeId);
  transitions.delete(nodeId);
}

const atDefault = computed(
  () => usePlayhead().resting.value && !transitions.size && !shownState.value,
);

const shownState = computed(
  () => [...active.values()].findLast(Boolean) ?? BASE_STATE,
);

export function useAnimationState() {
  function activeState(nodeId: string): string {
    return active.get(nodeId) ?? BASE_STATE;
  }

  function transition(nodeId: string): Transition | undefined {
    return transitions.get(nodeId);
  }

  function setState(nodeId: string, name: string) {
    halt(nodeId);
    active.set(nodeId, name);
  }

  function snapshot(): Record<string, string> {
    return Object.fromEntries(active);
  }

  function animateToState(
    nodeId: string,
    next: string,
    duration?: number | null,
  ) {
    const from = activeState(nodeId);

    if (from === next) return;

    const ms = duration ?? DEFAULT_HANDLER_DURATION;
    const base = useNodeComponents().getStoredComponent(
      nodeId,
      "core.base",
    )?.data;
    const easing = stateEasing(base, next || from);
    const before = transition(nodeId);
    const start = before?.from === next ? 1 - before.t : 0;

    setState(nodeId, next);

    if (ms <= 0 || start >= 1) return;

    transitions.set(nodeId, { from, to: next, t: start });

    const entry = transitions.get(nodeId)!;

    running.set(
      nodeId,
      animate(start, 1, {
        duration: (ms * (1 - start)) / 1000,
        ease: (p: number) => ease(easing, p, ms),
        onUpdate: (t) => (entry.t = t),
        onComplete: () => halt(nodeId),
      }),
    );
  }

  function leaveStates() {
    for (const nodeId of [...running.keys()]) halt(nodeId);

    active.clear();
  }

  function easeOut(except: string[] = []) {
    for (const nodeId of [...active.keys()])
      if (!except.includes(nodeId))
        animateToState(nodeId, BASE_STATE, PREVIEW_DURATION);
  }

  function editPose(nodeId: string, name: string) {
    easeOut([nodeId]);
    usePlayhead().reset();
    animateToState(nodeId, name, PREVIEW_DURATION);
  }

  function toDefault() {
    easeOut();
    usePlayhead().reset();
  }

  function restore(states: Record<string, string>) {
    for (const nodeId of new Set([...active.keys(), ...Object.keys(states)]))
      animateToState(nodeId, states[nodeId] ?? BASE_STATE);
  }

  function reset() {
    leaveStates();
    usePlayhead().reset();
  }

  return {
    atDefault,
    shownState,
    activeState,
    transition,
    setState,
    animateToState,
    editPose,
    leaveStates,
    easeOut,
    toDefault,
    snapshot,
    restore,
    reset,
  };
}
