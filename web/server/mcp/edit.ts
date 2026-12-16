import type { ComponentRow } from "../utils/peers";
import { lockReason } from "./lock";
import {
  deckScope,
  variableReason,
  type ConnectorDeck,
  type DeckScope,
  type LoadedDeck,
} from "./variables";

export type Edit = {
  node: string;
  component: ComponentType;
  patch: Record<string, unknown>;
  bind?: Record<string, string>;
};

export function asEdits(
  node: string,
  patches: Record<string, unknown> = {},
  bind: Record<string, string> = {},
): Edit[] {
  const edits = new Map<string, Edit>();

  function editOf(type: string) {
    const component = type as ComponentType;
    const edit: Edit = edits.get(type) ?? { node, component, patch: {} };

    edits.set(type, edit);

    return edit;
  }

  for (const [type, patch] of Object.entries(patches))
    editOf(type).patch = patch as Edit["patch"];

  for (const [key, expression] of Object.entries(bind)) {
    const [module, name = "", ...path] = key.split(".");
    const edit = editOf(`${module}.${name}`);

    edit.bind = { ...edit.bind, [path.join(".")]: expression };
  }

  return [...edits.values()];
}

const topOf = (path: string) => path.split(".")[0]!;

export const editedFields = ({ patch, bind = {} }: Edit) => [
  ...new Set([...Object.keys(patch), ...Object.keys(bind).map(topOf)]),
];

function valueAt(data: unknown, path: string) {
  return path
    .split(".")
    .reduce<unknown>(
      (at, key) =>
        isPlainObject(at) && Object.hasOwn(at, key) ? at[key] : undefined,
      data,
    );
}

// A bind is held to the rules of the value it resolves to.
function checkBind(
  node: NodeModel,
  { type, data }: ComponentRow,
  path: string,
  expression: string,
  deck?: ConnectorDeck,
): { problem: string } | { paint?: Record<string, unknown> } {
  const field = topOf(path);
  const problemIn = (patch: Record<string, unknown>) =>
    checkAiPatch(node.type, type, patch, deck);

  if (!aiFields(type, node.type).includes(field))
    return { problem: problemIn({ [field]: null })! };
  if (!expression) return {};
  if (!deck) return { problem: "variables need the deck" };

  const result = resolveSource(expression, deck.scope.scope(node));

  if (!result.ok) return { problem: `${path}: ${result.error}` };

  const { value } = result;
  const patch = patchAt(data, path.split("."), value);
  const asText = () => patchAt(data, path.split("."), String(value));
  const problem = problemIn(patch);

  // Text fields show a number as text.
  if (problem && (typeof value !== "number" || problemIn(asText())))
    return { problem };

  // Only a paint needs its stored value to change before a bind shows.
  const paint = patch[field];

  return isPlainObject(paint) && "type" in paint ? { paint: patch } : {};
}

function stateCopies(base: ComponentRow | undefined, type: ComponentType) {
  const states: Record<string, any> = base?.data.states ?? {};

  return Object.entries(states).flatMap(([name, state]) => {
    const copy = state?.overrides?.[type];

    return isPlainObject(copy) ? [{ name, copy }] : [];
  });
}

function hiddenReason(
  row: ComponentRow,
  field: string,
  base?: ComponentRow,
): string | undefined {
  const overridden = stateCopies(base, row.type).some(
    ({ copy }) =>
      Object.hasOwn(copy, field) && !deepEqual(copy[field], row.data[field]),
  );

  if (overridden) return "overridden by a state — change it in Quartz";
}

function trackedReason(
  type: ComponentType,
  field: string,
  anim?: ComponentRow,
) {
  const tracks: { type?: ComponentType; path?: unknown[] }[] =
    anim?.data.tracks ?? [];

  if (tracks.some((track) => track.type === type && track.path?.[0] === field))
    return "animated — remove its track before binding it";
}

function boundReason(
  row: ComponentRow,
  field: string,
  value: unknown,
  node: NodeModel,
  scope?: DeckScope,
) {
  const binds: Record<string, string> = row.data[BIND_KEY] ?? {};
  const path = Object.keys(binds).find(
    (key) =>
      topOf(key) === field && valueAt({ [field]: value }, key) !== undefined,
  );

  return path && variableReason(node, binds[path]!, scope);
}

function carryThrough(
  base: ComponentRow,
  type: ComponentType,
  before: Record<string, any>,
  after: Record<string, any>,
  fields: string[],
): ComponentRow | undefined {
  const states = { ...base.data.states };
  let changed = false;

  for (const { name, copy } of stateCopies(base, type)) {
    const stale = fields.filter(
      (field) =>
        Object.hasOwn(copy, field) && deepEqual(copy[field], before[field]),
    );

    if (!stale.length) continue;

    const updated = { ...copy };

    for (const field of stale) updated[field] = after[field];

    states[name] = {
      ...states[name],
      overrides: { ...states[name].overrides, [type]: updated },
    };
    changed = true;
  }

  return changed ? { ...base, data: { ...base.data, states } } : undefined;
}

export const aiDeck = (loaded: LoadedDeck): ConnectorDeck => ({
  fonts: new Set(fontsIn(loaded.rows)),
  scope: deckScope(loaded),
});

const movesRoot = (component: ComponentType, patch: Record<string, unknown>) =>
  component === "core.transform" ||
  (component === "core.animation" &&
    Array.isArray(patch.tracks) &&
    patch.tracks.some((track) => track?.type === "core.transform"));

// Linked copies receive the edited node's `settled`, so they convert with it.
export function convertedFor(
  write: ComponentRow[],
  nodes: NodeModel[],
  relocated: ComponentRow[],
) {
  const written = new Set(write.map((row) => row.node));
  const references = new Set(
    nodes.flatMap(({ id, reference }) =>
      written.has(id) && reference ? [reference] : [],
    ),
  );
  const touched = new Set(
    nodes
      .filter(
        ({ id, reference }) =>
          written.has(id) || (!!reference && references.has(reference)),
      )
      .map((node) => node.id),
  );

  return relocated.filter((row) => touched.has(row.node));
}

export function planFields(
  nodes: NodeModel[],
  rows: ComponentRow[],
  edits: Edit[],
  paid: (type: NodeType) => boolean = () => false,
  deck?: ConnectorDeck,
) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const stored = new Map(
    rows.map((row) => [componentKey(row.node, row.type), row]),
  );
  const write = new Map<string, ComponentRow>();
  const skipped: { node: string; reason: string }[] = [];
  const cleared = new Set<string>();

  const rowFor = (node: string, type: ComponentType) =>
    write.get(componentKey(node, type)) ?? stored.get(componentKey(node, type));

  const modeOf = (id?: string) =>
    id ? rowFor(id, "core.layout")?.data.mode : undefined;

  function boxless(node: NodeModel) {
    const above = parentPath(node.path);
    const parent = nodes.find(
      (other) => other.slides === node.slides && other.path === above,
    );

    return {
      free: isFreeLayout(modeOf(node.id)),
      inGrid: modeOf(parent?.id) === "grid",
    };
  }

  function refusalFor({ node: id, component, patch, bind = {} }: Edit) {
    const node = byId.get(id);

    if (!node) return "not in this deck";

    const locked = lockReason(node, paid);

    if (locked) return locked;

    if (node.path === ROOT_PATH && movesRoot(component, patch))
      return "a slide root fills the slide; place its children instead";

    if (!aiHolds(node.type, component) && !rowFor(id, component))
      return noComponent(node.type, component);

    const both = Object.keys(bind).find(
      (path) => valueAt(patch, path) !== undefined,
    );

    if (both)
      return `${component}: send a value or a bind for ${both}, not both`;

    return checkAiPatch(node.type, component, patch, deck) ?? undefined;
  }

  for (const edit of edits) {
    const { node: id, component, patch, bind = {} } = edit;
    const refusal = refusalFor(edit);

    if (refusal) {
      skipped.push({ node: id, reason: refusal });

      continue;
    }

    const node = byId.get(id)!;
    const data =
      rowFor(id, component)?.data ?? effectiveDefaults(node.type, component);
    const source = { node: id, type: component, data };
    const base = rowFor(id, "core.base");
    const anim = rowFor(id, "core.animation");
    const visible: Record<string, unknown> = {};
    const box = component === "core.transform" ? boxless(node) : undefined;
    const hiddenBy = (field: string) => hiddenReason(source, field, base);
    const boxedBy = (field: string) =>
      box && boxlessReason(field, box.free, box.inGrid);
    let bound = data;

    for (const [field, value] of Object.entries(patch)) {
      const reason =
        hiddenBy(field) ??
        boundReason(source, field, value, node, deck?.scope) ??
        boxedBy(field);

      if (reason)
        skipped.push({ node: id, reason: `${component}.${field}: ${reason}` });
      else visible[field] = value;
    }

    for (const [path, expression] of Object.entries(bind)) {
      const field = topOf(path);
      const hidden =
        (expression &&
          (trackedReason(component, field, anim) ?? hiddenBy(field))) ||
        boxedBy(field);
      const checked = hidden
        ? { problem: `${component}.${path}: ${hidden}` }
        : checkBind(node, source, path, expression, deck);

      if ("problem" in checked) {
        skipped.push({ node: id, reason: checked.problem });

        continue;
      }

      bound = writeBind(bound, path, expression);
      Object.assign(visible, checked.paint);
    }

    const fields = Object.keys(visible);

    if (bound !== data) fields.push(BIND_KEY);
    if (!fields.length) continue;

    const next = aiMerge(component, bound, visible);

    write.set(componentKey(id, component), { ...source, data: next });

    const derived = nodeData(node.type)?.childrenFrom;

    if (
      derived?.component === component &&
      !deepEqual(data[derived.field], next[derived.field])
    )
      cleared.add(id);

    const carried = base && carryThrough(base, component, data, next, fields);

    if (carried) write.set(componentKey(id, "core.base"), carried);
  }

  return { write: [...write.values()], skipped, cleared: [...cleared] };
}
