const SLIDE_DISTANCE = 40;
const HOVER_SCALE = 1.05;

// Where later moves were before an entrance pushed them, so they can go back.
const pushed = new Map<string, { plan: StatePlan; rest: StatePlan }>();

export function useEntrances() {
  const deck = useDeckStore();
  const history = useHistoryStore();
  const { getStoredComponent, isGridChild } = useNodeComponents();
  const { activeState, editPose, setState } = useAnimationState();
  const { dataOf, planOf, save } = useStatePlan();

  const hasState = ({ id }: Tree, name: string) =>
    !!dataOf(id, "core.base")?.states?.[name];

  const enterOf = (node: string) => planOf(node).enter;

  const editable = (nodes: Tree[]) =>
    unlockedOnly(nodes).filter(({ path }) => path !== ROOT_PATH);

  function canPose(node: Tree, field: string) {
    const free = isFreeLayout(dataOf(node.id, "core.layout")?.mode);

    return (
      !!dataOf(node.id, "core.transform") &&
      !boxlessReason(field, free, isGridChild(node))
    );
  }

  const canPreset = (node: Tree) => canPose(node, "opacity");

  function addState(node: string, name: string, state: Record<string, any>) {
    const base = getStoredComponent(node, "core.base");

    if (!base) return;

    const states = {
      ...base.data.states,
      [name]: { easing: DEFAULT_STATE_EASING, ...state },
    };

    deck.updateComponent(withData(base, { states }));
  }

  function changeEnter(node: string, changes: Partial<Entrance>) {
    const now = planOf(node);
    const last = pushed.get(node);
    const rest = last && deepEqual(now, last.plan) ? last.rest : now;
    const enter = { ...NEW_ENTRANCE, ...now.enter, ...changes };
    const plan = withEnter(rest, {
      ...enter,
      delay: roundTime(enter.delay),
      length: roundTime(enter.length),
    });

    return { node, plan, rest };
  }

  function putEnter({ node, plan, rest }: ReturnType<typeof changeEnter>) {
    save(node, plan);
    pushed.set(node, { plan: readMoves(writeMoves(plan)), rest });
  }

  const setEnter = (node: string, changes: Partial<Entrance>) =>
    putEnter(changeEnter(node, changes));

  function presetOf(node: Tree, preset: "fade-in" | "slide-up") {
    const y = dataOf(node.id, "core.transform")!.offset.y + SLIDE_DISTANCE;

    return { opacity: 0, ...(preset === "slide-up" && { offset: { y } }) };
  }

  function addEnter(nodes: Tree[], preset?: "fade-in" | "slide-up") {
    const free = editable(nodes).filter(
      (node) => !hasState(node, ENTER_STATE) && (!preset || canPreset(node)),
    );

    history.transact("Add Enter", () => {
      for (const node of free) {
        const pose = preset && { "core.transform": presetOf(node, preset) };

        addState(node.id, ENTER_STATE, { overrides: pose ?? {} });
        setEnter(node.id, {});
      }
    });

    if (!preset && free.length === 1) editPose(free[0]!.id, ENTER_STATE);
  }

  function addHover(nodes: Tree[]) {
    const free = editable(nodes).filter((node) => !hasState(node, HOVER_STATE));

    history.transact("Add Hover", () => {
      for (const node of free) {
        const { scale } = dataOf(node.id, "core.transform") ?? {};
        const grown = Math.round(scale * HOVER_SCALE * 100) / 100;

        addState(node.id, HOVER_STATE, {
          overrides: canPose(node, "scale")
            ? { "core.transform": { scale: grown } }
            : {},
        });
      }
    });

    if (free.length === 1 && !canPose(free[0]!, "scale"))
      editPose(free[0]!.id, HOVER_STATE);
  }

  function entering(nodes: Tree[]) {
    const ids = new Set(editable(nodes).map(({ id }) => id));

    return deck
      .currentFlat()
      .filter(({ id }) => ids.has(id))
      .flatMap(({ id }) => {
        const enter = enterOf(id);

        return enter ? [{ id, enter }] : [];
      });
  }

  function setStagger(nodes: Tree[], step: number) {
    const found = entering(nodes);
    const next = staggered(
      found.map(({ enter }) => enter),
      step,
    );
    // Each save makes the next read slow, so every plan is read first.
    const edits = found.map(({ id }, i) => changeEnter(id, next[i]!));

    history.transact("Stagger", () => edits.forEach(putEnter), {
      mergeKey: "stagger",
    });
  }

  function addsFor(nodes: Tree[]): ContextMenuItem[] {
    const free = editable(nodes);
    const still = free.filter((node) => !hasState(node, ENTER_STATE));
    const presets = still.some(canPreset);
    const blank = !presets && still.length === 1 && free.length === 1;

    return [
      ...(presets
        ? [
            { label: "Fade in", action: () => addEnter(nodes, "fade-in") },
            { label: "Slide up", action: () => addEnter(nodes, "slide-up") },
          ]
        : []),
      ...(blank ? [{ label: "Enter", action: () => addEnter(nodes) }] : []),
      ...(free.some((node) => !hasState(node, HOVER_STATE))
        ? [{ label: "Hover", action: () => addHover(nodes) }]
        : []),
    ];
  }

  const holdersOf = (node: string) => [
    ...deck.componentsOf(node),
    ...deck
      .peersOf(node, "core.base")
      .flatMap((peer) => deck.componentsOf(peer.node.id))
      .filter(({ type }) => type !== "core.base"),
  ];

  function drop(node: string, name: string) {
    if (activeState(node) === name) setState(node, BASE_STATE);

    for (const updated of removeState(holdersOf(node), name))
      deck.updateComponent(updated);
  }

  return {
    addState,
    enterOf,
    setEnter,
    addEnter,
    addsFor,
    entering,
    setStagger,
    holdersOf,
    drop,
  };
}
