export const renderScaleKey: InjectionKey<Ref<number>> = Symbol("renderScale");

export const presentingKey: InjectionKey<Ref<boolean>> = Symbol("presenting");

// False for someone watching another presenter: their events don't run.
export const interactiveKey: InjectionKey<Ref<boolean>> = Symbol("interactive");

export function useElementRenderer() {
  const { getStoredComponent, stagedData } = useNodeComponents();
  const { mediaUrl } = useAssetsStore();

  function findComponent(node: Tree, type: ComponentType) {
    return getStoredComponent(node.id, type);
  }

  const scale = inject(
    renderScaleKey,
    computed(() => 1),
  );

  const presenting = inject(presentingKey, ref(false));

  const { scopeFor } = useVariableScope();

  function resolveRender(node: Tree) {
    const def = getNodeType(node.type);

    if (!def) return undefined;

    let scopeId: string | undefined;
    let scope: Scope;

    function cachedScope(target: Tree) {
      if (scopeId !== target.id) {
        scope = scopeFor(target);
        scopeId = target.id;
      }

      return scope;
    }

    const ctx: RenderContext = {
      findComponent,
      data: (node: Tree, type: ComponentType) =>
        resolveData(stagedData(node, type), type, () => cachedScope(node)),
      optional: (node: Tree, type: ComponentType) =>
        findComponent(node, type)?.data,
      scale: scale.value,
      presenting: presenting.value,
      module: <T>(moduleId: string) => {
        const api = getModuleApi<T>(moduleId);

        if (!api) throw new Error(`Module "${moduleId}" is not registered`);

        return api;
      },
      assetUrl: mediaUrl,
    };

    return { element: def.renderer.element, ...def.renderer.render(node, ctx) };
  }

  return {
    resolveRender,
  };
}
