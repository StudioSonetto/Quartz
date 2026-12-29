export function useNodeComponents() {
  const { currentComponents, componentIndex } = storeToRefs(useDeckStore());
  const { scopeFor } = useVariableScope();
  const { activeState, transition } = useAnimationState();
  const { isCarried, poseTime, resting, sampleAt } = usePlayhead();
  const { glide } = useSlideGlide();

  function getStoredComponent(node: string, type: ComponentType) {
    return componentIndex.value.get(componentKey(node, type));
  }

  function shownComponent(component: ComponentModel): ShownComponent {
    const { node, type, data } = component;

    if (isStateless(type)) return component;

    const base = getStoredComponent(node, "core.base")?.data;
    const anim = getStoredComponent(node, "core.animation")?.data;
    const state = activeState(node);
    const played = playedData(base, anim, type, data);
    const shown = stateLook(type, played, overridesFor(base, state, type));

    return !state && shown === data
      ? component
      : { ...component, data: shown, shown };
  }

  function playedData(
    base: any,
    anim: any,
    type: ComponentType,
    data: Record<string, any>,
  ) {
    const sampled = sampleAt(anim, type, data);

    return resting.value || !anim?.stateKeys?.length
      ? sampled
      : scheduledData(base, anim.stateKeys, poseTime(anim), type, sampled);
  }

  // Current slide only: code resuming after an await should use the deck's getComponent.
  function getNodeComponent(
    node: string,
    type: ComponentType,
  ): ShownComponent | undefined {
    const stored = getStoredComponent(node, type);

    return stored && shownComponent(stored);
  }

  const stagedData = (node: Tree, type: ComponentType) =>
    glide(node.id, type, posedData(node, type), () =>
      carriedPaths(node.id, type),
    );

  function carriedPaths(node: string, type: ComponentType) {
    const anim = getStoredComponent(node, "core.animation")?.data;

    return isCarried(anim)
      ? drivenPaths(anim, getStoredComponent(node, "core.base")?.data, type)
      : [];
  }

  function posedData(node: Tree, type: ComponentType) {
    const anim = getStoredComponent(node.id, "core.animation")?.data;
    const base = getStoredComponent(node.id, "core.base")?.data;
    const raw = playedData(
      base,
      anim,
      type,
      getStoredComponent(node.id, type)?.data ??
        effectiveDefaults(node.type, type),
    );
    const state = activeState(node.id);
    const move = transition(node.id);

    if (!move && !state) return raw;

    const at = (name: string) =>
      stateLook(type, raw, overridesFor(base, name, type));

    if (!move) return at(state);

    const from = at(move.from);
    const to = at(move.to);

    return from === to ? from : blendData(from, to, move.t);
  }

  function renderData(node: Tree, type: ComponentType) {
    return resolveData(stagedData(node, type), type, () => scopeFor(node));
  }

  function getNodeComponents(node: string): ComponentModel[] {
    if (!currentComponents.value) return [];

    return currentComponents.value
      .filter((component) => component.node === node)
      .sort((a, b) => a.type.localeCompare(b.type));
  }

  function isGridChild(node: Tree) {
    const parent = node.parent;

    if (!parent) return false;

    return getNodeComponent(parent.id, "core.layout")?.data.mode === "grid";
  }

  function groupOffset(node: Tree) {
    let x = 0;
    let y = 0;

    for (let parent = node.parent; parent; parent = parent.parent) {
      if (parent.type !== "core.group" || parent.path === ROOT_PATH) continue;
      if (isGridChild(parent)) continue;
      if (renderData(parent, "core.layout").mode === "grid") continue;

      const { position } = renderData(parent, "core.transform");

      x += position.x;
      y += position.y;
    }

    return { x, y };
  }

  return {
    getNodeComponent,
    getStoredComponent,
    shownComponent,
    stagedData,
    renderData,
    getNodeComponents,
    isGridChild,
    groupOffset,
  };
}
