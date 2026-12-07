import type { ComponentRow } from "../utils/peers";
import { lockReason } from "./lock";

type Edit = {
  node: string;
  component: ComponentType;
  patch: Record<string, unknown>;
};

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
  anim?: ComponentRow,
): string | undefined {
  const tracks: { type?: ComponentType; path?: unknown[] }[] =
    anim?.data.tracks ?? [];
  const animated = tracks.some(
    (track) => track.type === row.type && track.path?.[0] === field,
  );

  if (animated) return "animated — change its track";

  const overridden = stateCopies(base, row.type).some(
    ({ copy }) =>
      Object.hasOwn(copy, field) && !deepEqual(copy[field], row.data[field]),
  );

  if (overridden) return "overridden by a state — change it in Quartz";

  if (row.data.$bind?.[field]) return "bound to a variable";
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

export const aiDeck = (rows: ComponentRow[]): AiDeck => ({
  fonts: new Set(fontsIn(rows)),
});

const movesRoot = (component: ComponentType, patch: Record<string, unknown>) =>
  component === "core.transform" ||
  (component === "core.animation" &&
    Array.isArray(patch.tracks) &&
    patch.tracks.some((track) => track?.type === "core.transform"));

export function planFields(
  nodes: NodeModel[],
  rows: ComponentRow[],
  edits: Edit[],
  paid: (type: NodeType) => boolean = () => false,
  deck?: AiDeck,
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

  function refusalFor({ node: id, component, patch }: Edit) {
    const node = byId.get(id);

    if (!node) return "not in this deck";

    const locked = lockReason(node, paid);

    if (locked) return locked;

    if (node.path === ROOT_PATH && movesRoot(component, patch))
      return "a slide root fills the slide; place its children instead";

    if (!aiHolds(node.type, component) && !rowFor(id, component))
      return noComponent(node.type, component);

    return checkAiPatch(node.type, component, patch, deck) ?? undefined;
  }

  for (const edit of edits) {
    const { node: id, component, patch } = edit;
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

    for (const [field, value] of Object.entries(patch)) {
      const reason =
        hiddenReason(source, field, base, anim) ??
        (box && boxlessReason(field, box.free, box.inGrid));

      if (reason)
        skipped.push({ node: id, reason: `${component}.${field}: ${reason}` });
      else visible[field] = value;
    }

    const fields = Object.keys(visible);

    if (!fields.length) continue;

    const next = aiMerge(component, data, visible);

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
