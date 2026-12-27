import type { ComponentRow } from "../utils/peers";
import { boxOf, movesRoot, valueAt } from "./edit";
import { lockReason } from "./lock";
import type { ConnectorDeck } from "./variables";

type Data = Record<string, any>;
type Move = { state: string; at: number; length: number; easing?: string };
type Timeline = { start?: string; moves: Move[] };

type Patches = Record<string, Record<string, unknown>>;

export type HoverEntry = {
  components?: Patches;
  length?: number;
  easing?: string;
};

export type EnterEntry = HoverEntry & { delay?: number };

export type StateEdit = {
  node: string;
  enter?: EnterEntry | null;
  hover?: HoverEntry | null;
  set?: {
    name: string;
    easing?: string;
    components?: Patches;
    reset?: string[];
  }[];
  remove?: string[];
  timeline?: Timeline;
};

const storedName = (name: string) =>
  name === DEFAULT_NAME ? BASE_STATE : name;

const hasState = (base: Data | undefined, name: string) =>
  !name || Object.hasOwn(base?.states ?? {}, name);

const FADE_IN = { "core.transform": { opacity: 0 } };

const notAState = (name: string) => `"${name}" isn't a state on this node`;

export function handlerProblem(base: Data | undefined, handlers: unknown) {
  if (!Array.isArray(handlers)) return undefined;

  const unknown = handlers.find(
    ({ action, state = "" }) => isStateAction(action) && !hasState(base, state),
  );

  return unknown && notAState(unknown.state);
}

export function readStates(rows: ComponentRow[], node: NodeType) {
  const dataOf = (type: ComponentType) =>
    rows.find((row) => row.type === type)?.data;
  const base = dataOf("core.base");
  const { enter, start, moves } = readMoves(
    dataOf("core.animation")?.stateKeys,
  );

  function read(name: string) {
    const { easing, overrides = {} } = base!.states[name];
    const components = Object.entries<Data>(overrides).flatMap(
      ([type, override]) => {
        const writable = aiFields(type as ComponentType, node);
        const fields = Object.entries(override).filter(([key]) =>
          writable.includes(key),
        );

        return fields.length ? [[type, Object.fromEntries(fields)]] : [];
      },
    );

    return {
      ...(easing && { easing }),
      components: Object.fromEntries(components) as Patches,
    };
  }

  const names = stateNames(base);
  const states = names
    .filter((name) => !isBuiltIn(name))
    .map((name) => ({ name, ...read(name) }));

  const timeline: Timeline = {
    start: stateLabel(start),
    moves: moves.map(({ name, from, to, easing }) => ({
      state: stateLabel(name),
      at: from,
      length: to - from,
      ...(easing && { easing }),
    })),
  };

  return {
    ...(names.includes(ENTER_STATE) && {
      enter: {
        ...read(ENTER_STATE),
        ...(enter && { delay: enter.delay, length: enter.length }),
        ...(enter?.easing && { easing: enter.easing }),
      },
    }),
    ...(names.includes(HOVER_STATE) && {
      hover: {
        ...read(HOVER_STATE),
        length: base!.states[HOVER_STATE].length ?? DEFAULT_HOVER_LENGTH,
      },
    }),
    ...(states.length ? { states } : {}),
    ...(start || moves.length ? { timeline } : {}),
  };
}

function plannedMoves({ start = DEFAULT_NAME, moves }: Timeline): StatePlan {
  return {
    start: storedName(start),
    moves: moves.map(({ state, at, length, easing }) => ({
      name: storedName(state),
      from: at,
      to: at + length,
      easing,
    })),
  };
}

function movesProblem({ start, moves }: StatePlan, base: Data) {
  const unknown = [start, ...moves.map(({ name }) => name)].find(
    (name) => !hasState(base, name),
  );

  if (unknown) return notAState(unknown);

  const ordered = moves.every(
    ({ from, to }, i) => from >= (moves[i - 1]?.to ?? 0) && to > from,
  );

  if (!ordered) return "moves must be in order and not overlap";
  if (moves.some(({ from, to }) => from % TIME_STEP || to % TIME_STEP))
    return `move times must be on the ${TIME_STEP} ms grid`;
}

const unboundBy = (data: Data, patch: Record<string, unknown>) =>
  Object.keys(bindsOf(data))
    .filter((path) => valueAt(patch, path) !== undefined)
    .reduce((out, path) => writeBind(out, path, ""), data);

export function planStates(
  nodes: NodeModel[],
  rows: ComponentRow[],
  edits: StateEdit[],
  paid: (type: NodeType) => boolean = () => false,
  deck?: ConnectorDeck,
) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const stored = new Map(
    rows.map((row) => [componentKey(row.node, row.type), row]),
  );
  const write = new Map<string, ComponentRow>();
  const skipped: { node: string; reason: string }[] = [];

  function plan(edit: StateEdit, draft: Map<string, ComponentRow>) {
    const { set = [], remove = [], timeline, enter, hover } = edit;
    const node = byId.get(edit.node);

    if (!node) return "not in this deck";

    const locked = lockReason(node, paid);

    if (locked) return locked;

    const named = [...set.map(({ name }) => name), ...remove];
    const timed = timeline?.moves.map(({ state }) => state) ?? [];
    const builtIn = [...named, timeline?.start ?? "", ...timed].find(isBuiltIn);

    if (builtIn) return `use the ${builtIn.toLowerCase()} field instead`;
    if (named.includes(DEFAULT_NAME))
      return `"${DEFAULT_NAME}" can't be changed or removed as a state; use set_fields`;

    const rowOf = (type: ComponentType, id = node.id) => {
      const key = componentKey(id, type);

      return draft.get(key) ?? write.get(key) ?? stored.get(key);
    };
    const put = (row: ComponentRow) =>
      draft.set(componentKey(row.node, row.type), row);
    const defaultsOf = (type: ComponentType): ComponentRow => ({
      node: node.id,
      type,
      data: effectiveDefaults(node.type, type),
    });
    const box = boxOf(nodes, node, (id) => rowOf("core.layout", id));

    function patchProblem(type: ComponentType, patch: Data) {
      if (isStateless(type)) return `${type} can't differ per state`;
      if (node!.path === ROOT_PATH && movesRoot(type, patch))
        return "a slide root fills the slide; change its children instead";
      if (!rowOf(type))
        return aiHolds(node!.type, type)
          ? `add ${type} with set_fields first`
          : noComponent(node!.type, type);

      const derived = nodeData(node!.type)?.childrenFrom;

      if (derived?.component === type && Object.hasOwn(patch, derived.field))
        return `${type}.${derived.field} can't differ per state`;

      const problem = checkAiPatch(node!.type, type, patch, deck);

      if (problem) return problem;
      if (type !== "core.transform") return undefined;

      for (const field of Object.keys(patch)) {
        const reason = boxlessReason(field, box.free, box.inGrid);

        if (reason) return `${type}.${field}: ${reason}`;
      }
    }

    const base = rowOf("core.base") ?? defaultsOf("core.base");
    let data: Data = base.data;

    const poses: NonNullable<StateEdit["set"]> = [...set];

    if (enter) {
      const isNew = !hasState(data, ENTER_STATE);
      const components = enter.components ?? (isNew ? FADE_IN : {});

      poses.push({ name: ENTER_STATE, components });
    }

    if (hover) {
      const { components, easing } = hover;

      if (!components && !hasState(data, HOVER_STATE))
        return "hover needs components: what changes under the pointer";

      poses.push({ name: HOVER_STATE, components, easing });
    }

    for (const { name, easing, components = {}, reset = [] } of poses) {
      const prior = hasState(data, name)
        ? data.states[name]
        : { easing: DEFAULT_STATE_EASING, overrides: {} };

      data = {
        ...data,
        states: {
          ...data.states,
          [name]: { ...prior, ...(easing && { easing }) },
        },
      };

      for (const field of reset) {
        const [module, component, ...path] = field.split(".");
        const type = `${module}.${component}` as ComponentType;
        const override = overridesFor(data, name, type);
        const covered = changedFields(type, override).filter(
          (changed) =>
            !path.length || isSelfOrDescendantPath(changed, path.join(".")),
        );

        if (!covered.length) return `"${name}" doesn't change ${field}`;

        data = withOverride(
          data,
          name,
          type,
          covered.reduce<Data | undefined>(
            (out, changed) => out && withoutField(out, changed),
            override,
          ),
        );
      }

      for (const [key, patch] of Object.entries(components)) {
        const type = key as ComponentType;
        const problem = patchProblem(type, patch);

        if (problem) return `${name}: ${problem}`;

        const shown = rowOf(type)!.data;
        const look = stateLook(type, shown, overridesFor(data, name, type));
        const next = aiMerge(type, unboundBy(look, patch), patch);

        data = withOverride(data, name, type, stateChanges(type, shown, next));
      }
    }

    if (hover?.length !== undefined)
      data = setNested(data, ["states", HOVER_STATE, "length"], hover.length);

    if (data !== base.data) put({ ...base, data });

    const gone = [
      ...remove,
      ...(enter === null ? [ENTER_STATE] : []),
      ...(hover === null ? [HOVER_STATE] : []),
    ];

    for (const name of gone) {
      if (!hasState(rowOf("core.base")?.data, name)) return notAState(name);

      const holders = [
        rowOf("core.base"),
        ...[node, ...baseCopies(nodes, node)].flatMap(({ id }) => [
          rowOf("core.event", id),
          rowOf("core.animation", id),
        ]),
      ].filter((row) => !!row);

      for (const row of removeState(holders, name)) put(row);
    }

    if (!timeline && !enter) return undefined;
    if (!aiHolds(node.type, "core.animation"))
      return noComponent(node.type, "core.animation");

    const anim = rowOf("core.animation") ?? defaultsOf("core.animation");
    const prior = readMoves(anim.data.stateKeys);
    const next = timeline ? plannedMoves(timeline) : prior;
    const problem =
      timeline && movesProblem(next, rowOf("core.base")?.data ?? {});

    if (problem) return problem;

    const entrance = enter
      ? { ...NEW_ENTRANCE, ...prior.enter, ...enter }
      : prior.enter;
    const arrived = arrivalOf(entrance);

    if (next.moves[0] && next.moves[0].from < arrived)
      return `moves must start after Enter ends (${arrived} ms)`;

    const stateKeys = writeMoves({ ...next, enter: entrance });

    put({ ...anim, data: { ...anim.data, stateKeys } });
  }

  for (const edit of edits) {
    const draft = new Map<string, ComponentRow>();
    const reason = plan(edit, draft);

    if (reason) skipped.push({ node: edit.node, reason });
    else for (const [key, row] of draft) write.set(key, row);
  }

  return { write: [...write.values()], skipped };
}

export function planStagger(
  nodes: NodeModel[],
  rows: ComponentRow[],
  { nodes: ids, step }: { nodes: string[]; step: number },
  paid: (type: NodeType) => boolean = () => false,
) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const anims = new Map(
    rows
      .filter((row) => row.type === "core.animation")
      .map((row) => [row.node, row]),
  );
  const skipped: { node: string; reason: string }[] = [];

  const entering = [...new Set(ids)].flatMap((id) => {
    const node = byId.get(id);
    const row = anims.get(id);
    const plan = readMoves(row?.data.stateKeys);
    const reason = node ? lockReason(node, paid) : "not in this deck";

    if (node && row && plan.enter && !reason)
      return [{ slide: node.slides, row, plan, enter: plan.enter }];

    skipped.push({ node: id, reason: reason ?? "has no enter to stagger" });

    return [];
  });

  const groups = Map.groupBy(entering, ({ slide }) => slide);
  const write = [...groups.values()].flatMap((group) => {
    const enters = staggered(
      group.map(({ enter }) => enter),
      step,
    );

    return group.map(({ row, plan }, i): ComponentRow => {
      const stateKeys = writeMoves(withEnter(plan, enters[i]!));

      return { ...row, data: { ...row.data, stateKeys } };
    });
  });

  return { write, skipped };
}
