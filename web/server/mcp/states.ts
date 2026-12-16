import type { ComponentRow } from "../utils/peers";
import { boxOf, movesRoot, valueAt } from "./edit";
import { lockReason } from "./lock";
import type { ConnectorDeck } from "./variables";

type Data = Record<string, any>;
type Move = { state: string; at: number; length: number; easing?: string };
type Timeline = { start?: string; moves: Move[] };

export type StateEdit = {
  node: string;
  set?: {
    name: string;
    easing?: string;
    components?: Record<string, Record<string, unknown>>;
    reset?: string[];
  }[];
  remove?: string[];
  timeline?: Timeline;
};

const storedName = (name: string) =>
  name === DEFAULT_NAME ? BASE_STATE : name;

const hasState = (base: Data | undefined, name: string) =>
  !name || Object.hasOwn(base?.states ?? {}, name);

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
  const { start, moves } = readMoves(dataOf("core.animation")?.stateKeys);

  const states = stateNames(base).map((name) => {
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
      name,
      ...(easing && { easing }),
      components: Object.fromEntries(components),
    };
  });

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

  function copiesOf(node: NodeModel) {
    if (!node.reference || !syncs(node, "core.base")) return [];

    return nodes.filter(
      (other) =>
        other.slides !== node.slides &&
        other.reference === node.reference &&
        other.type === node.type &&
        syncs(other, "core.base"),
    );
  }

  function plan(edit: StateEdit, draft: Map<string, ComponentRow>) {
    const { set = [], remove = [], timeline } = edit;
    const node = byId.get(edit.node);

    if (!node) return "not in this deck";

    const locked = lockReason(node, paid);

    if (locked) return locked;
    if ([...set.map(({ name }) => name), ...remove].includes(DEFAULT_NAME))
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

    for (const { name, easing, components = {}, reset = [] } of set) {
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

    if (data !== base.data) put({ ...base, data });

    for (const name of remove) {
      if (!hasState(rowOf("core.base")?.data, name)) return notAState(name);

      const holders = [
        rowOf("core.base"),
        ...[node, ...copiesOf(node)].flatMap(({ id }) => [
          rowOf("core.event", id),
          rowOf("core.animation", id),
        ]),
      ].filter((row) => !!row);

      for (const row of removeState(holders, name)) put(row);
    }

    if (!timeline) return undefined;
    if (!aiHolds(node.type, "core.animation"))
      return noComponent(node.type, "core.animation");

    const moves = plannedMoves(timeline);
    const problem = movesProblem(moves, rowOf("core.base")?.data ?? {});

    if (problem) return problem;

    const anim = rowOf("core.animation") ?? defaultsOf("core.animation");

    put({ ...anim, data: { ...anim.data, stateKeys: writeMoves(moves) } });
  }

  for (const edit of edits) {
    const draft = new Map<string, ComponentRow>();
    const reason = plan(edit, draft);

    if (reason) skipped.push({ node: edit.node, reason });
    else for (const [key, row] of draft) write.set(key, row);
  }

  return { write: [...write.values()], skipped };
}
