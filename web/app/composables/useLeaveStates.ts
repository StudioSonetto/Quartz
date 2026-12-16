export function useLeaveStates() {
  const deck = useDeckStore();
  const { resting } = usePlayhead();
  const { easeOut, leaveStates, setState, snapshot } = useAnimationState();
  const { getStoredComponent } = useNodeComponents();

  watch(resting, (on) => on || leaveStates(), { flush: "sync" });

  // A press lands on a group's child first, so its groups keep their state.
  watch(
    () => deck.selectedNodes,
    (nodes) =>
      easeOut(
        nodes.flatMap((node) =>
          [...ancestors(node)]
            .filter((n) => n === node || n.path !== ROOT_PATH)
            .map((n) => n.id),
        ),
      ),
  );

  const gone = computed(() =>
    Object.entries(snapshot()).flatMap(([node, name]) => {
      const base = getStoredComponent(node, "core.base");

      return name && !base?.data.states?.[name] ? [node] : [];
    }),
  );

  watch(gone, (nodes) => {
    for (const node of nodes) setState(node, BASE_STATE);
  });
}
