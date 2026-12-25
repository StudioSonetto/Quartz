export const bindContextKey: InjectionKey<ComputedRef<ComponentModel[]>> =
  Symbol("bindContext");

export function bindContext() {
  return inject(
    bindContextKey,
    computed(() => [] as ComponentModel[]),
  );
}

export function useBoundSource(path: () => string | undefined) {
  const components = bindContext();

  const source = computed<string | undefined>(() => {
    const key = path();

    return key ? mergedValue(components.value, [BIND_KEY, key]) : undefined;
  });

  return { components, source };
}

type Candidate = { name: string; value?: Value };
type BindResult = { ok: true } | { ok: false; error: string };

const refuse = (error: string): BindResult => ({ ok: false, error });

export function useBinding(
  path: () => string,
  kind: () => VariableKind | undefined,
) {
  const deck = useDeckStore();
  const history = useHistoryStore();
  const { components, source } = useBoundSource(path);
  const { chainFor, scopeFor } = useVariableScope();

  const scopeNode = computed(() => deck.selectedNodes[0] ?? null);

  const scopeHere = (node: Tree) =>
    fieldScope(scopeFor(node), components.value[0]?.type ?? "", path());

  const fits = (own: VariableKind) => {
    const wanted = kind();

    return (
      !wanted || own === wanted || (wanted === "string" && own === "number")
    );
  };

  const candidates = computed<Candidate[]>(() => {
    const node = scopeNode.value;

    if (!node) return [];

    const scope = scopeFor(node);
    const nearest = new Map<string, VariableDef>();

    for (const entry of chainFor(node).flat())
      if (entry.name && !nearest.has(entry.name))
        nearest.set(entry.name, entry);

    const own = [...nearest.values()]
      .filter((entry) => fits(entry.kind))
      .map(({ name }) => {
        const result = resolveSource(hole(name), scope);

        return { name, value: result.ok ? result.value : undefined };
      });
    const builtins = Object.entries(deck.builtins)
      .filter(([, value]) => fits(typeof value as VariableKind))
      .map(([name, value]) => ({ name, value }));

    return [...own, ...builtins];
  });

  const resolved = computed(() => {
    const node = scopeNode.value;

    return source.value && node
      ? resolveSource(source.value, scopeHere(node))
      : undefined;
  });

  const error = computed(() => {
    const result = resolved.value;

    if (!result) return null;
    if (!result.ok) return result.error;

    // Stored sources predate the current kind, and nothing re-checks them: a
    // mismatch reaches the property as text and renders as a broken value.
    return kindProblem(result.value, kind());
  });

  const value = computed(() =>
    resolved.value?.ok ? resolved.value.value : undefined,
  );

  const literal = computed(() =>
    kind() && !source.value
      ? literalSource(mergedValue(components.value, path().split(".")))
      : undefined,
  );

  const canSave = computed(() => literal.value !== undefined);

  function usable(expression: string, node: Tree): Resolved {
    const scope = scopeHere(node);
    const problem = formulaProblem(expression, scope, (value) =>
      kindProblem(value, kind()),
    );

    return problem
      ? { ok: false, error: problem }
      : resolveSource(expression, scope);
  }

  function bind(expression: string): BindResult {
    for (const component of components.value) {
      const node = deck.getNodeAsTree(component.node);
      const result = node && usable(expression, node);

      if (result && !result.ok) return result;
    }

    ensureFonts(fontsInFormula(expression));

    for (const component of components.value) {
      deck.updateComponent({
        ...component,
        data: writeBind(component.data, path(), expression),
      });
    }

    return { ok: true };
  }

  function unlink() {
    const wanted = kind();

    history.transact("Unlink variable", () => {
      for (const component of components.value) {
        const node = deck.getNodeAsTree(component.node);
        const own = bindsOf(component.data)[path()];
        const data = writeBind(component.data, path(), "");
        const result = node && own ? usable(own, node) : undefined;

        deck.updateWithContent({
          ...component,
          data: result?.ok
            ? setNested(
                data,
                path().split("."),
                wanted === "string" ? String(result.value) : result.value,
              )
            : data,
        });
      }
    });
  }

  function save(name: string): BindResult {
    const root = deck.currentTree;
    const base = root && deck.getComponent(root.id, "core.base");
    const expression = literal.value;
    const own = kind();

    if (!base || !own || expression === undefined)
      return refuse("This value can't be saved");
    if (isNodeLocked(root)) return refuse("Unlock the slide first");

    const taken = deck.selectedNodes.some((node) =>
      scopeFor(node).variable(name),
    );

    if (taken) return refuse(`"${name}" is already used`);

    const variables: VariableDef[] = [
      ...(base.data.variables ?? []),
      { name, kind: own, expression },
    ];
    const problem = variableProblems(variables).get(variables.length - 1);

    if (problem) return refuse(problem);

    return history.transact("Add variable", () => {
      deck.updateComponent(withData(base, { variables }));

      return bind(hole(name));
    });
  }

  return { source, candidates, value, canSave, error, bind, unlink, save };
}
