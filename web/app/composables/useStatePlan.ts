export const STATE_DRAG = "application/x-quartz-state";

export function useStatePlan() {
  const deck = useDeckStore();
  const { keyTime } = usePlayhead();
  const { getStoredComponent } = useNodeComponents();

  const dataOf = (node: string, type: ComponentType) =>
    getStoredComponent(node, type)?.data;

  const planOf = (node: string) =>
    readMoves(dataOf(node, "core.animation")?.stateKeys);

  function save(node: string, plan: StatePlan) {
    deck.addComponent(node, "core.animation");
    deck.patchAnimation(node, () => ({ stateKeys: writeMoves(plan) }));
  }

  function easeKey(node: string, t: number, easing: string) {
    deck.patchAnimation(node, (data) => ({
      stateKeys: setEasingAt(data.stateKeys, t, easing || undefined),
    }));
  }

  const placeTime = (node: string) =>
    keyTime(dataOf(node, "core.animation")) ??
    planOf(node).moves.at(-1)?.to ??
    0;

  function canPlace(node: string, name: string) {
    const plan = planOf(node);

    return placeMove(plan, name, placeTime(node)) !== plan;
  }

  function place(node: string, name: string, t = placeTime(node)) {
    const plan = planOf(node);
    const next = placeMove(plan, name, t);

    if (next !== plan) save(node, next);
  }

  function startWith(node: string, name: string) {
    save(node, { ...planOf(node), start: name });
  }

  function usesOf(node: string, name: string): string[] {
    const { enter, start, moves } = planOf(node);
    const handlers: EventHandler[] = dataOf(node, "core.event")?.handlers ?? [];
    const hovers =
      name === HOVER_STATE && !handlers.some(({ on }) => on === "hover");

    return [
      ...(enter && name === ENTER_STATE ? [formatSeconds(enter.delay)] : []),
      ...(start === name ? ["start"] : []),
      ...(hovers ? ["on hover"] : []),
      ...moves
        .filter((move) => move.name === name)
        .map((move) => formatSeconds(move.from)),
      ...handlers
        .filter((handler) => namesState(handler, name))
        .map((handler) => `on ${handler.on}`),
    ];
  }

  return {
    dataOf,
    planOf,
    save,
    easeKey,
    canPlace,
    place,
    startWith,
    usesOf,
  };
}
