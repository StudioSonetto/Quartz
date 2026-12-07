const ROOT_COMPONENTS: ComponentType[] = ["core.base", "core.layout"];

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
    (handler.action === "setState" || handler.action === "toggleState") &&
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

function withoutKey(data: Record<string, any>, key: string) {
  const { [key]: _gone, ...rest } = data;

  return rest;
}

function withoutOpacity(data: Record<string, any>) {
  const rest = withoutKey(data, "opacity");

  if (!rest.$bind) return rest;

  const bind = withoutKey(rest.$bind, "opacity");

  return Object.keys(bind).length
    ? { ...rest, $bind: bind }
    : withoutKey(rest, "$bind");
}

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
      source.data = withoutOpacity(source.data);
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
      if (!isPlainObject(overrides["core.transform"])) continue;

      const next = { ...states[name].overrides };
      const transform = next["core.transform"];

      if (!Object.hasOwn(transform, "opacity"))
        next["core.transform"] = withOpacityOf(transform, copy);

      next[type] = withoutOpacity(copy);
      states[name] = { ...state, overrides: next };
      changed = true;
    }
  }

  if (!changed) return;

  base.data = { ...base.data, states };
  relocated?.push(base);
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

      continue;
    }

    const def = nodeData(node.type);

    if (!def) {
      result.push(...kept);

      continue;
    }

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
  }

  return result;
}
