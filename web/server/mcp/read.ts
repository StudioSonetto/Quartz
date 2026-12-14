import type { ComponentRow } from "../utils/peers";
import { lockReason } from "./lock";

export interface ReadNode {
  id: string;
  type: NodeType;
  name: string;
  fields: Partial<Record<ComponentType, Record<string, unknown>>>;
  locked?: string;
  canAdd?: ComponentType[];
  children: ReadNode[];
}

export function readTree(
  nodes: NodeModel[],
  rows: ComponentRow[],
  slideIndex: Map<string, number>,
  paid: (type: NodeType) => boolean = () => false,
): { slide: number; nodes: ReadNode[] }[] {
  const normalised = normaliseComponents(nodes, structuredClone(rows));
  const byNode = Map.groupBy(normalised, (row) => row.node);

  const read = (node: Tree): ReadNode => {
    const fields: ReadNode["fields"] = {};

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
      fields,
      ...(locked ? { locked } : {}),
      ...(canAdd.length ? { canAdd } : {}),
      children: node.children.map(read),
    };
  };

  return [...Map.groupBy(nodes, (node) => node.slides).entries()]
    .map(([slide, group]) => {
      const tree = buildTree(group);

      return {
        slide: slideIndex.get(slide) ?? 0,
        nodes: (tree.id ? [tree] : tree.children).map(read),
      };
    })
    .sort((a, b) => a.slide - b.slide);
}
