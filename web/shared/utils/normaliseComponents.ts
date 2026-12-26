const ROOT_COMPONENTS: ComponentType[] = [
  "core.base",
  "core.layout",
  "core.transition",
];

const ROOT_LAYOUT_DEFAULTS = {
  background: { type: "colour", value: "#FAFAFA" },
};

function completeRows(node: NodeModel, kept: ComponentModel[]) {
  const root = node.path === ROOT_PATH;
  const holder = root ? "core.group" : node.type;
  const dropped = root ? "core.transform" : "core.transition";
  const rows = kept.filter((c) => c.type !== dropped);
  const guaranteed = root
    ? ROOT_COMPONENTS
    : nodeData(node.type)?.defaultComponents.map(entryType);

  if (!guaranteed) return rows;

  const defaultsOf = (type: ComponentType) => {
    const defaults = effectiveDefaults(holder, type);

    return root && type === "core.layout"
      ? deepMerge(defaults, ROOT_LAYOUT_DEFAULTS)
      : defaults;
  };

  const complete = (c: ComponentModel) => {
    c.data = deepMerge(defaultsOf(c.type), c.data);

    return c;
  };

  return [
    ...guaranteed.map((type) => {
      const existing = rows.find((c) => c.type === type);

      return existing
        ? complete(existing)
        : ({ node: node.id, type, data: defaultsOf(type) } as ComponentModel);
    }),
    ...rows.filter((c) => !guaranteed.includes(c.type)).map(complete),
  ];
}

export function normaliseComponents(
  nodes: NodeModel[],
  components: ComponentModel[],
): ComponentModel[] {
  const byNode = Map.groupBy(components, (c) => c.node);

  return nodes.flatMap((node) => completeRows(node, byNode.get(node.id) ?? []));
}
