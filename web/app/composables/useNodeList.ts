import { useDraggable } from "vue-draggable-plus";

// A list of hierarchy rows that can be dragged.
export function useNodeList(
  el: Ref<HTMLElement | undefined>,
  node: () => Tree,
) {
  const list = computed({
    get: () => node().children,
    set: (value) => {
      node().children = value;
    },
  });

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
    onEnd: ({ item }: { item: HTMLElement }) =>
      useSharedStore().dropped(item.dataset.nodeId!),
  });

  return list;
}
