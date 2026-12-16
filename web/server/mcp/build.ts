import type { ComponentRow } from "../utils/peers";
import {
  handlerProblem,
  planStates,
  type EnterEntry,
  type HoverEntry,
  type StateEdit,
} from "./states";
import type { ConnectorDeck } from "./variables";

export interface BuildNode {
  type: NodeType;
  name?: string;
  components?: Partial<Record<ComponentType, Record<string, unknown>>>;
  enter?: EnterEntry;
  hover?: HoverEntry;
  children?: BuildNode[];
}

type Parent = { type: NodeType; path: string; grid?: boolean };

export function planTree(
  parent: Parent & { slides: string; nextOrder: number },
  tree: BuildNode[],
  paid: (type: NodeType) => boolean,
  deck?: ConnectorDeck,
): { nodes: NodeModel[]; rows: ComponentRow[] } | { error: string } {
  const nodes: NodeModel[] = [];
  const rows: ComponentRow[] = [];
  const moving: { at: string; edit: StateEdit }[] = [];

  function boxlessRefusal(item: BuildNode, mode: unknown, into: Parent) {
    const free = isFreeLayout(mode as string | undefined);
    const fields = Object.keys(item.components?.["core.transform"] ?? {});

    for (const field of fields) {
      const reason = boxlessReason(field, free, !!into.grid);

      if (reason) return `core.transform.${field}: ${reason}`;
    }
  }

  function refusalFor(item: BuildNode, into: Parent) {
    const def = nodeData(item.type);

    if (!def?.ai) return `${item.type} can't be created`;
    if (paid(item.type)) return `${item.type} needs Pro`;
    if (!canContain(into.type, item.type))
      return `${into.type} can't contain ${item.type}`;

    for (const [component, patch] of Object.entries(item.components ?? {})) {
      const type = component as ComponentType;

      if (!aiHolds(item.type, type)) return noComponent(item.type, type);

      const error =
        checkAiPatch(item.type, type, patch, deck) ??
        handlerProblem(undefined, patch.handlers);

      if (error) return error;
    }
  }

  function add(
    item: BuildNode,
    at: string,
    into: Parent,
    order: number,
  ): string | undefined {
    const refusal = refusalFor(item, into);

    if (refusal) return `${at}: ${refusal}`;

    const def = nodeData(item.type)!;
    const id = crypto.randomUUID();
    const path = childPath(into.path, id);

    nodes.push({
      id,
      name: item.name ?? def.label,
      path,
      reference: null,
      unsynced: null,
      locked: false,
      slides: parent.slides,
      type: item.type,
      sort_order: order,
    });

    const types = new Set([
      ...def.defaultComponents.map(entryType),
      ...(Object.keys(item.components ?? {}) as ComponentType[]),
    ]);

    for (const type of types) {
      const defaults = effectiveDefaults(item.type, type);
      const created = deepMerge(defaults, def.createdWith?.[type] ?? {});
      const data = aiMerge(type, created, item.components?.[type] ?? {});

      rows.push({ node: id, type, data });
    }

    const mode = rows.find(
      (row) => row.node === id && row.type === "core.layout",
    )?.data.mode;
    const { enter, hover } = item;

    if (enter || hover) moving.push({ at, edit: { node: id, enter, hover } });

    const boxless = boxlessRefusal(item, mode, into);

    if (boxless) return `${at}: ${boxless}`;

    for (const [index, child] of (item.children ?? []).entries()) {
      const error = add(
        child,
        `${at}.children[${index}]`,
        { type: item.type, path, grid: mode === "grid" },
        index,
      );

      if (error) return error;
    }
  }

  for (const [index, item] of tree.entries()) {
    const error = add(
      item,
      `slides[${index}]`,
      parent,
      parent.nextOrder + index,
    );

    if (error) return { error };
  }

  const above = {
    id: "parent",
    slides: parent.slides,
    type: parent.type,
    path: parent.path,
  } as NodeModel;
  const layout: ComponentRow = {
    node: above.id,
    type: "core.layout",
    data: { mode: parent.grid ? "grid" : "free" },
  };
  const { write, skipped } = planStates(
    [above, ...nodes],
    [layout, ...rows],
    moving.map(({ edit }) => edit),
    paid,
    deck,
  );
  const [problem] = skipped;

  if (problem) {
    const { at } = moving.find(({ edit }) => edit.node === problem.node)!;

    return { error: `${at}: ${problem.reason}` };
  }

  const latest = new Map(
    [...rows, ...write].map((row) => [componentKey(row.node, row.type), row]),
  );

  return { nodes, rows: [...latest.values()] };
}

export function linkedRootMode(
  nodes: NodeModel[],
  rows: ComponentRow[],
  slideIndex: Map<string, number>,
): string | undefined {
  const at = (node: NodeModel) => slideIndex.get(node.slides) ?? Infinity;
  const roots = nodes
    .filter(
      (node) =>
        node.path === ROOT_PATH &&
        node.reference === "root" &&
        syncs(node, "core.layout"),
    )
    .sort((a, b) => at(a) - at(b));

  for (const root of roots) {
    const layout = rows.find(
      (row) => row.node === root.id && row.type === "core.layout",
    );

    if (layout) return layout.data.mode;
  }
}
