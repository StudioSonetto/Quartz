export const marqueeKey: InjectionKey<{ begin?: (event: MouseEvent) => void }> =
  Symbol("marquee");

export const pathToolKey: InjectionKey<{
  press?: (event: PointerEvent) => void;
}> = Symbol("pathTool");

export function useNodeSelection() {
  const deck = useDeckStore();
  const { selectedNodeIds, anchorId, currentTree } = storeToRefs(deck);
  const atelier = useAtelierStore();
  const { release } = useHistoryStore();

  function commitFocus(soleId: string | null, onCanvas = false) {
    atelier.setHighlighted(soleId);

    if (!soleId) return;

    if (onCanvas) {
      nextTick(() =>
        document.getElementById(soleId)?.focus({ preventScroll: true }),
      );
    } else {
      atelier.setFocus("properties");
      focusProperties();
    }
  }

  function select(node: Tree, { handOffFocus = true, onCanvas = false } = {}) {
    if (deck.soleSelected?.id === node.id) return;

    release();
    selectedNodeIds.value = [node.id];
    anchorId.value = node.id;

    if (handOffFocus) commitFocus(node.id, onCanvas);
    else atelier.setHighlighted(node.id);
  }

  function toggle(node: Tree, onCanvas = false) {
    const ids = selectedNodeIds.value;

    release();
    selectedNodeIds.value = ids.includes(node.id)
      ? ids.filter((id) => id !== node.id)
      : [...ids, node.id];

    anchorId.value = node.id;

    commitFocus(deck.soleSelected?.id ?? null, onCanvas);
  }

  function range(node: Tree) {
    if (!currentTree.value) return;

    const anchor = deck.anchorId;

    if (!anchor) return select(node);

    const order = hierarchyRows(currentTree.value).map((n) => n.id);
    const ids = rangeIds(order, anchor, node.id);

    release();
    selectedNodeIds.value = ids.length ? ids : [node.id];

    commitFocus(deck.soleSelected?.id ?? null);
  }

  function extendSelection(nodes: Tree[]) {
    const add = unlockedOnly(nodes).map((n) => n.id);

    release();
    selectedNodeIds.value = [...new Set([...selectedNodeIds.value, ...add])];

    commitFocus(deck.soleSelected?.id ?? null, true);
  }

  function selectFromEvent(node: Tree, event: MouseEvent): boolean {
    if (atelier.activeTool !== "select") return false;
    if (isNodeLocked(node)) return false;

    event.stopPropagation();
    if (event.button === 2 && selectedNodeIds.value.includes(node.id))
      return true;
    if (event.shiftKey || event.metaKey || event.ctrlKey) {
      if (event.type === "mousedown") toggle(node, true);

      return true;
    }
    select(node, { onCanvas: true });

    return true;
  }

  function clear() {
    release();
    selectedNodeIds.value = [];
    anchorId.value = null;
    atelier.setHighlighted(null);
    atelier.setFocus(null);

    (document.activeElement as HTMLElement | null)?.blur();
  }

  return { select, toggle, range, extendSelection, selectFromEvent, clear };
}
