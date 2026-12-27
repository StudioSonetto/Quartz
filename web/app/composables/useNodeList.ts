import { useDraggable } from "vue-draggable-plus";

// The tree as it was, since the drag library edits it before a drop is known
// to be a share or an unshare.
let before: NodeModel[] = [];
let crossed: { id: string; to: "shared" | "slide" } | undefined;
let order: string[] = [];

// A list of hierarchy rows that can be dragged. A slide root's list leaves its
// shared nodes to the Shared section.
export function useNodeList(
  el: Ref<HTMLElement | undefined>,
  node: () => Tree,
  section = false,
) {
  const deck = useDeckStore();
  const shared = useSharedStore();

  const isShared = (n: Tree) => !!shared.sideOf(n);

  const list = computed({
    get() {
      const { path, children } = node();

      return section
        ? children.filter(isShared)
        : path === ROOT_PATH
          ? children.filter((n) => !isShared(n))
          : children;
    },
    set(value) {
      const parent = node();

      if (!section && parent.path !== ROOT_PATH) {
        parent.children = value;

        return;
      }

      const rest = parent.children.filter((n) => isShared(n) !== section);

      if (section) parent.children = [...value.filter(isShared), ...rest];
      else {
        order = value.map((n) => n.id);
        parent.children = [...rest, ...value];
      }
    },
  });

  function finish() {
    const drop = crossed;
    const slide = deck.currentSlides?.id;

    crossed = undefined;

    if (!drop || !slide) return deck.reorderNodes();

    deck.trees.set(slide, buildTree(before));

    if (drop.to === "shared") return void shared.share(drop.id);

    const wanted = order;

    useHistoryStore().transact("Move to This Slide", () => {
      shared.unshare(drop.id);

      const root = deck.currentTree!;

      if (shared.sideOf(deck.getNodeAsTree(drop.id)!)) return;

      root.children = [
        ...root.children.filter(isShared),
        ...wanted.flatMap((id) => root.children.find((n) => n.id === id) ?? []),
      ];
      deck.reorderNodes();
    });
  }

  useDraggable(el, list, {
    group: {
      name: "nodes",
      put: (_to, _from, dragEl) =>
        canContain(node().type, dragEl.dataset.nodeType as NodeType),
    },
    filter: ".node-locked",
    animation: 200,
    clone: (node: Tree) =>
      JSON.parse(
        JSON.stringify(node, (key, value) =>
          key === "parent" ? undefined : value,
        ),
      ),
    onStart: () => {
      before = stripTree(deck.currentFlat());
      crossed = undefined;
    },
    onAdd: ({ clonedData }: { clonedData: Tree }) => {
      if (section) crossed = { id: clonedData.id, to: "shared" };
      else if (node().path === ROOT_PATH && isShared(clonedData))
        crossed = { id: clonedData.id, to: "slide" };
    },
    onEnd: finish,
  });

  return list;
}
