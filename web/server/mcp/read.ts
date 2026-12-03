import type { ComponentRow } from "../utils/peers";

export interface ReadNode {
  id: string;
  type: NodeType;
  name: string;
  fields: Partial<Record<ComponentType, Record<string, unknown>>>;
  locked?: string;
  children: ReadNode[];
}

export function readTree(
  nodes: NodeModel[],
  rows: ComponentRow[],
  slideIndex: Map<string, number>,
): { slide: number; nodes: ReadNode[] }[] {
  const normalised = normaliseComponents(nodes, structuredClone(rows));
  const byNode = Map.groupBy(normalised, (row) => row.node);

  const read = (node: Tree): ReadNode => {
    const fields: ReadNode["fields"] = {};

    for (const row of byNode.get(node.id) ?? []) {
      const listed = componentData(row.type)?.ai?.fields ?? [];
      const visible = listed.filter((key) => Object.hasOwn(row.data, key));

      if (listed.length)
        fields[row.type] = Object.fromEntries(
          visible.map((key) => [key, row.data[key]]),
        );
    }

    return {
      id: node.id,
      type: node.type,
      name: node.name,
      fields,
      ...(node.locked ? { locked: "locked in Quartz" } : {}),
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
