const alignOps: { op: AlignOp; title: string; icon: string }[] = [
  { op: "left", title: "Align Left", icon: "i-carbon-align-horizontal-left" },
  {
    op: "centreH",
    title: "Align Centre",
    icon: "i-carbon-align-horizontal-center",
  },
  {
    op: "right",
    title: "Align Right",
    icon: "i-carbon-align-horizontal-right",
  },
  { op: "top", title: "Align Top", icon: "i-carbon-align-vertical-top" },
  {
    op: "middleV",
    title: "Align Middle",
    icon: "i-carbon-align-vertical-center",
  },
  {
    op: "bottom",
    title: "Align Bottom",
    icon: "i-carbon-align-vertical-bottom",
  },
];

const alignCommands: Command[] = alignOps.map(({ op, title, icon }, i) => ({
  id: `core.selection.align.${op}`,
  title,
  category: "Arrange",
  menu: { node: 51 + i, selection: 10 + i * 10 },
  submenu: "Align",
  icon,
  when: (ctx) => ctx.alignableNodes.length >= 1,
  run: () => useAlignment().align(op),
}));

const distributeCommands: Command[] = [
  {
    axis: "h" as const,
    title: "Distribute Horizontally",
    icon: "i-carbon-distribute-horizontal-center",
  },
  {
    axis: "v" as const,
    title: "Distribute Vertically",
    icon: "i-carbon-distribute-vertical-center",
  },
].map(({ axis, title, icon }, i) => ({
  id: `core.selection.distribute.${axis}`,
  title,
  category: "Arrange",
  menu: { node: 57 + i, selection: 70 + i * 10 },
  submenu: "Distribute",
  icon,
  when: (ctx) => ctx.alignableNodes.length >= 3,
  run: () => useAlignment().distribute(axis),
}));

const withoutRoot = (nodes: Tree[]) =>
  nodes.filter((n) => n.path !== ROOT_PATH).length;

function nudge(
  { history, deck, atelier }: CommandContext,
  x: number,
  y: number,
) {
  if (atelier.activeTool !== "select") return;

  const comps = useNodeComponents();
  const nodes = movableNodes(deck.selectedNodes);

  if (!nodes.length) return;

  const moved = nodes.map((node) => {
    const transform = comps.getNodeComponent(node.id, "core.transform")!;
    const { position } = comps.renderData(node, "core.transform");

    return withData(transform, {
      position: {
        ...transform.data.position,
        x: position.x + x,
        y: position.y + y,
      },
    });
  });

  history.transact(
    "Nudge",
    () => moved.forEach((c) => deck.updateComponent(c)),
    {
      mergeKey: `nudge:${nodes.map((n) => n.id).join()}`,
    },
  );
}

const nudgeCommands: Command[] = [
  { side: "left", x: -1, y: 0 },
  { side: "right", x: 1, y: 0 },
  { side: "up", x: 0, y: -1 },
  { side: "down", x: 0, y: 1 },
].flatMap(({ side, x, y }) =>
  [1, 10].map((step) => ({
    id: `core.selection.nudge.${side}.${step}`,
    keys: [`${step > 1 ? "shift+" : ""}arrow${side}`],
    title: "Nudge",
    category: "Arrange",
    palette: false,
    undoable: false,
    when: (ctx) => withoutRoot(ctx.selectedNodes) >= 1,
    run: (ctx) => nudge(ctx, x * step, y * step),
  })),
);

const groupCommand: Command = {
  id: "core.selection.group",
  keys: ["mod+g"],
  title: "Group Selection",
  category: "Arrange",
  menu: { node: 50, selection: 90 },
  icon: "i-carbon-group-objects",
  when: (ctx) => withoutRoot(ctx.unlockedNodes) >= 2,
  run: (ctx) => ctx.deck.groupSelection(),
};

const ungroupCommand: Command = {
  id: "core.selection.ungroup",
  keys: ["mod+shift+g"],
  title: "Ungroup",
  category: "Arrange",
  menu: { node: 60, selection: 100 },
  icon: "i-carbon-ungroup-objects",
  when: (ctx) =>
    ctx.unlockedNodes.some(
      (n: Tree) => n.type === "core.group" && n.path !== ROOT_PATH,
    ),
  run: (ctx) => ctx.deck.ungroupSelection(),
};

const duplicateCommand: Command = {
  id: "core.selection.duplicate",
  keys: ["mod+d"],
  title: "Duplicate",
  category: "Edit",
  menu: { node: 40, selection: 110 },
  icon: "i-carbon-copy",
  when: (ctx) => withoutRoot(ctx.selectedNodes) >= 1,
  run: () => useClipboardStore().duplicateSelection(),
};

const copyCommand: Command = {
  id: "core.selection.copy",
  keys: ["mod+c"],
  title: "Copy",
  category: "Edit",
  menu: { node: 10 },
  icon: "i-carbon-copy-file",
  when: (ctx) => withoutRoot(ctx.selectedNodes) >= 1,
  undoable: false,
  run: () => useClipboardStore().copySelection(),
};

const cutCommand: Command = {
  id: "core.selection.cut",
  keys: ["mod+x"],
  title: "Cut",
  category: "Edit",
  menu: { node: 20 },
  icon: "i-carbon-cut",
  when: (ctx) => withoutRoot(ctx.unlockedNodes) >= 1,
  run: () => useClipboardStore().cutSelection(),
};

const pasteCommand: Command = {
  id: "core.selection.paste",
  keys: ["mod+v"],
  title: "Paste",
  category: "Edit",
  menu: { node: 30, canvas: 10 },
  icon: "i-carbon-paste",
  native: true,
  run: async () => usePaste().pasteFrom(await readClipboard()),
};

export default [
  ...alignCommands,
  ...distributeCommands,
  ...nudgeCommands,
  groupCommand,
  ungroupCommand,
  duplicateCommand,
  copyCommand,
  cutCommand,
  pasteCommand,
];
