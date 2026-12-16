const ROOT_COMPONENTS: ComponentType[] = [
  "core.base",
  "core.layout",
  "core.transition",
];

const ROOT_LAYOUT_DEFAULTS = {
  background: { type: "colour", value: "#FAFAFA" },
};

function relocateStates(
  nodeId: string,
  kept: ComponentModel[],
  relocated?: ComponentModel[],
) {
  const anim = kept.find((c) => c.type === "core.animation");

  if (!anim || !isPlainObject(anim.data?.states)) return;

  const { states, tracks, stateKeys, ...timing } = anim.data;

  if (!Object.keys(states).length) return;

  let base = kept.find((c) => c.type === "core.base");

  if (!base) {
    base = { node: nodeId, type: "core.base", data: {} } as ComponentModel;

    kept.push(base);
  }

  const moved = Object.fromEntries(
    Object.entries(states).map(([name, state]: [string, any]) => [
      name,
      { easing: DEFAULT_STATE_EASING, ...timing, ...state },
    ]),
  );

  base.data = {
    ...base.data,
    states: { ...moved, ...(base.data.states ?? {}) },
  };

  anim.data = { tracks: tracks ?? [], stateKeys: stateKeys ?? [] };

  relocated?.push(base, anim);
}

function relocateStateTiming(
  kept: ComponentModel[],
  relocated?: ComponentModel[],
) {
  const base = kept.find((c) => c.type === "core.base");

  if (!base || !isPlainObject(base.data?.states)) return;

  const timings = new Map<string, number>();

  const states = Object.fromEntries(
    Object.entries(base.data.states).map(([name, state]: [string, any]) => {
      const {
        duration,
        delay: _delay,
        repeat: _repeat,
        repeatType: _repeatType,
        ...rest
      } = state ?? {};

      if (typeof duration === "number") timings.set(name, duration);

      return [name, rest];
    }),
  );

  if (deepEqual(base.data.states, states)) return;

  base.data = { ...base.data, states };

  relocated?.push(base);

  const events = kept.find((c) => c.type === "core.event");

  if (!timings.size || !Array.isArray(events?.data?.handlers)) return;

  const handlers = events.data.handlers.map((handler: any) =>
    handler.duration === undefined &&
    isStateAction(handler.action) &&
    timings.has(handler.state)
      ? { ...handler, duration: timings.get(handler.state) }
      : handler,
  );

  if (deepEqual(handlers, events.data.handlers)) return;

  events.data = { ...events.data, handlers };

  relocated?.push(events);
}

const OPACITY_SOURCES: ComponentType[] = ["core.typography", "core.media"];

const isOpacityTrack = (track: any, types: ComponentType[]) =>
  types.includes(track?.type) &&
  track.path?.length === 1 &&
  track.path[0] === "opacity";

function withOpacityOf(
  target: Record<string, any>,
  source: Record<string, any>,
) {
  const bound = source.$bind?.opacity;
  const next = { ...target, opacity: source.opacity };

  if (!bound || target.$bind?.opacity) return next;

  return { ...next, $bind: { ...target.$bind, opacity: bound } };
}

function relocateOpacityValue(
  nodeId: string,
  kept: ComponentModel[],
  relocated?: ComponentModel[],
) {
  for (const type of OPACITY_SOURCES) {
    const source = kept.find((c) => c.type === type);

    if (!source || !Object.hasOwn(source.data ?? {}, "opacity")) continue;

    const found = kept.find((c) => c.type === "core.transform");
    const transform =
      found ??
      ({ node: nodeId, type: "core.transform", data: {} } as ComponentModel);

    if (!found) kept.push(transform);

    if (Object.hasOwn(transform.data, "opacity")) {
      source.data = withoutField(source.data, "opacity") ?? {};
      relocated?.push(source);
    } else {
      transform.data = withOpacityOf(transform.data, source.data);
      relocated?.push(transform);
    }
  }
}

function relocateOpacityTracks(
  kept: ComponentModel[],
  relocated?: ComponentModel[],
) {
  const anim = kept.find((c) => c.type === "core.animation");
  const tracks = anim?.data?.tracks;

  if (!Array.isArray(tracks)) return;
  if (!tracks.some((t) => isOpacityTrack(t, OPACITY_SOURCES))) return;

  const has = tracks.some((t) => isOpacityTrack(t, ["core.transform"]));
  const next = tracks.flatMap((track) => {
    if (!isOpacityTrack(track, OPACITY_SOURCES)) return [track];

    return has ? [] : [{ ...track, type: "core.transform" }];
  });

  anim!.data = { ...anim!.data, tracks: next };
  relocated?.push(anim!);
}

function relocateOpacityStates(
  kept: ComponentModel[],
  relocated?: ComponentModel[],
) {
  const base = kept.find((c) => c.type === "core.base");

  if (!base || !isPlainObject(base.data?.states)) return;

  const states: Record<string, any> = { ...base.data.states };
  let changed = false;

  for (const [name, state] of Object.entries(states)) {
    const overrides = state?.overrides;

    if (!isPlainObject(overrides)) continue;

    for (const type of OPACITY_SOURCES) {
      const copy = overrides[type];

      if (!isPlainObject(copy) || !Object.hasOwn(copy, "opacity")) continue;

      const next = { ...states[name].overrides };
      const transform = next["core.transform"] ?? {};

      if (!Object.hasOwn(transform, "opacity"))
        next["core.transform"] = withOpacityOf(transform, copy);

      next[type] = withoutField(copy, "opacity") ?? {};
      states[name] = { ...state, overrides: next };
      changed = true;
    }
  }

  if (!changed) return;

  base.data = { ...base.data, states };
  relocated?.push(base);
}

const isPaintSource = (value: unknown) =>
  typeof value === "string" && !value.startsWith("#");

function settledValue(track: Track, stored: any, loops: boolean) {
  const fades = isOpacityTrack(track, ["core.transform"]);
  const last = track.keys.at(-1)!.value;

  if (loops && !(fades && stored === 0)) return stored;
  if (typeof last === "string" && isPaintSource(stored)) return stored;

  return fades ? Math.max(...track.keys.map((key) => Number(key.value))) : last;
}

const shownByCopies = (node: NodeModel, { type, path }: Track) =>
  !!node.reference &&
  !syncs(node, "core.animation") &&
  syncs(node, channelOf(type, path[0]!));

const isUnsettled = (node: NodeModel, kept: ComponentModel[]) =>
  !!nodeData(node.type) &&
  kept.some((c) => c.type === "core.animation" && !c.data?.settled);

function settleAnimated(
  node: NodeModel,
  rows: ComponentModel[],
  relocated?: ComponentModel[],
) {
  const anim = rows.find((c) => c.type === "core.animation")!;
  const tracks = ((anim.data.tracks ?? []) as Track[]).filter(
    (track) => track.keys?.length,
  );

  for (const track of tracks) {
    const target = rows.find((c) => c.type === track.type);
    const stored = at(target?.data, track.path);

    if (!target || stored == null || shownByCopies(node, track)) continue;

    const value = settledValue(track, stored, !!anim.data.loop);

    if (value === stored) continue;

    target.data = setNested(target.data, track.path, value);
    relocated?.push(target);
  }

  if (tracks.length) relocated?.push(anim);
}

const hasOldStates = (node: NodeModel, kept: ComponentModel[]) =>
  !!nodeData(node.type) &&
  kept.some(
    ({ type, data }) =>
      type === "core.base" && !data?.settled && stateNames(data).length > 0,
  );

function diffStates(
  node: NodeModel,
  rows: ComponentModel[],
  relocated?: ComponentModel[],
) {
  const base = rows.find((c) => c.type === "core.base")!;
  const anim = rows.find((c) => c.type === "core.animation")?.data;
  const tracks = ((anim?.tracks ?? []) as Track[]).filter(
    (track) => track.keys?.length,
  );
  const states = Object.entries<any>(base.data.states);
  const types = states.flatMap(([, state]) =>
    Object.keys(state?.overrides ?? {}),
  ) as ComponentType[];

  // Its units are unknown until the module is attached.
  if (types.some((type) => !componentData(type))) {
    base.data = withoutField(base.data, "settled")!;

    return;
  }

  const scheduled = new Set(
    ((anim?.stateKeys ?? []) as StateKey[]).map((key) => key.name),
  );
  const dataOf = (type: ComponentType) =>
    rows.find((c) => c.type === type)?.data ??
    effectiveDefaults(node.type, type);

  // A copy used to show Default's variables, so it takes them before the diff.
  const boundLike = (data: Record<string, any>, copy: Record<string, any>) =>
    Object.keys(bindsOf(data))
      .filter((path) => !isBound(copy, path))
      .reduce((out, path) => withFieldOf(out, data, path), copy);

  function scheduledFields(type: ComponentType) {
    const data = dataOf(type);

    return [...scheduled].flatMap((name) => {
      const copy = overridesFor(base.data, name, type);

      return copy
        ? changedFields(type, stateChanges(type, data, boundLike(data, copy)))
        : [];
    });
  }

  // Copies share their states, so they must all keep the same fields.
  const unshared = (type: ComponentType, field: string) =>
    !!node.reference &&
    (!syncs(node, "core.animation") ||
      !syncs(node, channelOf(type, field.split(".")[0]!)));

  const tracked = (type: ComponentType, copy: any, field: string) =>
    tracks.some(
      (track) =>
        track.type === type &&
        isSelfOrDescendantPath(track.path.join("."), field) &&
        (!!anim?.loop || at(copy, track.path) !== track.keys.at(-1)!.value),
    );

  const posed = new Map(types.map((type) => [type, scheduledFields(type)]));

  function changesOf(type: ComponentType, own: any) {
    const data = dataOf(type);
    const copy = boundLike(data, own);
    const changes = stateChanges(type, data, copy) ?? {};
    const held = changedFields(type, changes);

    return changedFields(type, copy)
      .filter(
        (field) =>
          !held.includes(field) &&
          (unshared(type, field) ||
            tracked(type, copy, field) ||
            anySets(posed.get(type)!, field)),
      )
      .reduce((out, field) => withFieldOf(out, copy, field), changes);
  }

  base.data = {
    ...base.data,
    states: Object.fromEntries(
      states.map(([name, state]) => {
        const overrides = Object.entries<any>(state?.overrides ?? {}).flatMap(
          ([key, copy]) => {
            const type = key as ComponentType;
            const changes =
              isStateless(type) || !isPlainObject(copy)
                ? {}
                : changesOf(type, copy);

            return Object.keys(changes).length ? [[type, changes]] : [];
          },
        );

        return [name, { ...state, overrides: Object.fromEntries(overrides) }];
      }),
    ),
  };

  if (!relocated?.includes(base)) relocated?.push(base);
}

function completeRows(node: NodeModel, kept: ComponentModel[]) {
  const result: ComponentModel[] = [];

  if (node.path === ROOT_PATH) {
    for (const type of ROOT_COMPONENTS) {
      const eff =
        type === "core.layout"
          ? deepMerge(
              effectiveDefaults("core.group", type),
              ROOT_LAYOUT_DEFAULTS,
            )
          : effectiveDefaults("core.group", type);

      const existing = kept.find((c) => c.type === type);

      if (existing) {
        existing.data = deepMerge(eff, migrated(type, existing.data));

        result.push(existing);
      } else {
        result.push({ node: node.id, type, data: eff } as ComponentModel);
      }
    }

    for (const c of kept) {
      if (ROOT_COMPONENTS.includes(c.type) || c.type === "core.transform")
        continue;

      c.data = deepMerge(
        effectiveDefaults("core.group", c.type),
        migrated(c.type, c.data),
      );

      result.push(c);
    }

    return result;
  }

  const def = nodeData(node.type);

  kept = kept.filter((c) => c.type !== "core.transition");

  if (!def) return kept;

  const guaranteed = def.defaultComponents.map(entryType);

  for (const type of guaranteed) {
    const eff = effectiveDefaults(node.type, type);
    const existing = kept.find((c) => c.type === type);

    if (existing) {
      existing.data = deepMerge(eff, migrated(type, existing.data));

      result.push(existing);
    } else {
      result.push({ node: node.id, type, data: eff } as ComponentModel);
    }
  }

  for (const c of kept) {
    if (guaranteed.includes(c.type)) continue;

    c.data = deepMerge(
      effectiveDefaults(node.type, c.type),
      migrated(c.type, c.data),
    );

    result.push(c);
  }

  return result;
}

export function normaliseComponents(
  nodes: NodeModel[],
  components: ComponentModel[],
  relocated?: ComponentModel[],
): ComponentModel[] {
  const result: ComponentModel[] = [];

  for (const node of nodes) {
    const kept = components.filter((c) => c.node === node.id);

    relocateStates(node.id, kept, relocated);
    relocateStateTiming(kept, relocated);
    relocateOpacityValue(node.id, kept, relocated);
    relocateOpacityTracks(kept, relocated);
    relocateOpacityStates(kept, relocated);

    const unsettled = isUnsettled(node, kept);
    const oldStates = hasOldStates(node, kept);
    const rows = completeRows(node, kept);

    if (unsettled) settleAnimated(node, rows, relocated);
    if (oldStates) diffStates(node, rows, relocated);

    result.push(...rows);
  }

  return result;
}
