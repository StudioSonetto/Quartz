const isLockedType = (node: Tree) =>
  flattenTree(node).some(
    (n) =>
      !isTypeUnlocked(n.type) ||
      useDeckStore()
        .componentsOf(n.id)
        .some((c) => !isTypeUnlocked(c.type)),
  );

const isSharedTop = (node: Tree) =>
  node.parent?.path === ROOT_PATH && !!useSharedStore().sideOf(node);

const sole = ({ soleSelected: node }: CommandContext) =>
  node && node.path !== ROOT_PATH && !isNodeLocked(node) ? node : undefined;

const share: Command = {
  id: "core.shared.share",
  title: "Share on Every Slide",
  category: "Node",
  menu: { node: 46 },
  icon: "i-carbon-pin",
  // It records its own step, since it may ask first.
  undoable: false,
  when: (ctx) => {
    const node = sole(ctx);

    return !!node && !isSharedTop(node) && !isLockedType(node);
  },
  run: async (ctx) => void (await useSharedStore().share(sole(ctx)!.id)),
};

const unshare: Command = {
  id: "core.shared.unshare",
  title: "Move to This Slide",
  category: "Node",
  menu: { node: 46 },
  icon: "i-carbon-unlink",
  undoable: false,
  when: (ctx) => {
    const node = sole(ctx);

    return !!node && isSharedTop(node);
  },
  run: (ctx) => useSharedStore().unshare(sole(ctx)!.id),
};

export default [share, unshare];
