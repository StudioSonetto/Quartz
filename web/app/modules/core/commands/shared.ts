const sole = ({ soleSelected: node }: CommandContext) =>
  node && node.path !== ROOT_PATH && !isNodeLocked(node) ? node : undefined;

const share: Command = {
  id: "core.shared.share",
  title: "Put on Every Slide",
  category: "Node",
  menu: { node: 46 },
  icon: "i-carbon-pin",
  // It records its own step, since it may ask first.
  undoable: false,
  when: (ctx) => {
    const node = sole(ctx);

    return (
      !!node &&
      !useSharedStore().isSharedTop(node) &&
      !useSharedStore().holdsLocked(node)
    );
  },
  run: (ctx) => useSharedStore().share(sole(ctx)!.id),
};

const unshare: Command = {
  id: "core.shared.unshare",
  title: "Keep on This Slide Only",
  category: "Node",
  menu: { node: 46 },
  icon: "i-carbon-unlink",
  undoable: false,
  when: (ctx) => {
    const node = sole(ctx);

    return !!node && useSharedStore().isSharedTop(node);
  },
  run: (ctx) => useSharedStore().unshare(sole(ctx)!.id),
};

const hide: Command = {
  id: "core.shared.hide",
  title: "Hide on This Slide",
  category: "Node",
  icon: "i-carbon-view-off",
  undoable: false,
  when: (ctx) => {
    const node = sole(ctx);
    const entry =
      node &&
      useSharedStore().isSharedTop(node) &&
      useSharedStore().entryOf(node);

    return !!entry && entry.slides.length > 1;
  },
  run: (ctx) => {
    const node = sole(ctx)!;

    useSharedStore().hide(node.reference!, [node.slides]);
  },
};

const hidden = () => useSharedStore().list.filter((entry) => !entry.here);

const show: Command = {
  id: "core.shared.show",
  title: "Show Nodes Hidden on This Slide",
  category: "Node",
  icon: "i-carbon-view",
  when: () => hidden().length > 0,
  run: ({ deck }) => {
    const slide = deck.currentSlides?.id;

    if (slide)
      for (const { reference } of hidden())
        useSharedStore().show(reference, [slide]);
  },
};

export default [share, unshare, hide, show];
