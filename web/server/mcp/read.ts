import type { ComponentRow } from "../utils/peers";
import { lockReason } from "./lock";
import { readStates } from "./states";
import type { DeckScope } from "./variables";

type Bound = { source: string } & ({ value: Value } | { error: string });

interface ReadSlide {
  slide: number;
  builtins: { "slides.index": number };
  nodes: ReadNode[];
}

type ReadStates = ReturnType<typeof readStates>;

export interface ReadNode extends ReadStates {
  id: string;
  type: NodeType;
  name: string;
  fields: Partial<Record<ComponentType, Record<string, unknown>>>;
  variables?: { name: string; kind: VariableKind; value: string }[];
  bound?: Record<string, Bound>;
  linked?: true;
  locked?: string;
  canAdd?: ComponentType[];
  children: ReadNode[];
}

export function readTree(
  nodes: NodeModel[],
  rows: ComponentRow[],
  slideIndex: Map<string, number>,
  scope: DeckScope,
  paid: (type: NodeType) => boolean = () => false,
): ReadSlide[] {
  const normalised = normaliseComponents(nodes, structuredClone(rows));
  const byNode = Map.groupBy(normalised, (row) => row.node);
  const slidesOf = new Map<string, Set<string>>();

  for (const { reference, slides } of nodes)
    if (reference)
      slidesOf.set(
        reference,
        (slidesOf.get(reference) ?? new Set()).add(slides),
      );

  const read = (node: Tree): ReadNode => {
    const fields: ReadNode["fields"] = {};
    const bound: Record<string, Bound> = {};
    const [own = []] = scope.chain(node);
    const variables = own
      .filter(({ name }) => name)
      .map(({ name, kind, expression }) => ({ name, kind, value: expression }));

    for (const row of byNode.get(node.id) ?? []) {
      const listed =
        node.path === ROOT_PATH && row.type === "core.transform"
          ? []
          : aiFields(row.type, node.type);
      const shown = Object.keys(componentData(row.type)?.ai?.readOnly ?? {});
      const visible = [...listed, ...shown].filter((key) =>
        Object.hasOwn(row.data, key),
      );

      if (listed.length)
        fields[row.type] = Object.fromEntries(
          visible.map((key) => [key, row.data[key]]),
        );

      for (const [path, source] of Object.entries(bindsOf(row.data))) {
        if (!listed.includes(path.split(".")[0]!)) continue;

        const result = resolveSource(source, scope.scope(node));

        bound[`${row.type}.${path}`] = result.ok
          ? { source, value: result.value }
          : { source, error: result.error };
      }
    }

    const locked = lockReason(node, paid);
    const has = new Set((byNode.get(node.id) ?? []).map((row) => row.type));
    const canAdd = locked
      ? []
      : aiOptional(node.type).filter((t) => !has.has(t));

    return {
      id: node.id,
      type: node.type,
      name: node.name,
      ...(node.path !== ROOT_PATH &&
      (slidesOf.get(node.reference ?? "")?.size ?? 0) > 1
        ? { linked: true as const }
        : {}),
      fields,
      ...(variables.length ? { variables } : {}),
      ...(Object.keys(bound).length ? { bound } : {}),
      ...readStates(byNode.get(node.id) ?? [], node.type),
      ...(locked ? { locked } : {}),
      ...(canAdd.length ? { canAdd } : {}),
      children: node.children.map(read),
    };
  };

  return [...Map.groupBy(nodes, (node) => node.slides).entries()]
    .map(([slide, group]) => {
      const tree = buildTree(group);
      const index = slideIndex.get(slide) ?? 0;

      return {
        slide: index,
        builtins: { "slides.index": index + 1 },
        nodes: (tree.id ? [tree] : tree.children).map(read),
      };
    })
    .sort((a, b) => a.slide - b.slide);
}
