function isAlignable(node: Tree, comps: ReturnType<typeof useNodeComponents>) {
  if (isNodeLocked(node)) return false;

  const transform = comps.getNodeComponent(node.id, "core.transform");

  if (!transform) return false;

  if (anyBound(transform.data, ["position.x", "position.y"])) return false;
  if (comps.isGridChild(node)) return false;

  if (
    getNodeType(node.type)?.sizing === "derived" &&
    comps.renderData(node, "core.layout").mode !== "grid"
  )
    return false;

  return true;
}

export function alignableNodes(nodes: Tree[]): Tree[] {
  const comps = useNodeComponents();

  return nodes.filter((n) => isAlignable(n, comps));
}

type Offsets = Map<string, { x: number; y: number }>;

export function useAlignment() {
  const deck = useDeckStore();
  const { selectedNodes } = storeToRefs(deck);
  const { canvasSize } = storeToRefs(useAtelierStore());
  const comps = useNodeComponents();
  const { scale } = useCanvasScale();

  function layerOffset(node: Tree) {
    let x = 0;
    let y = 0;

    for (let parent = node.parent; parent; parent = parent.parent) {
      if (parent.path === ROOT_PATH || comps.isGridChild(parent)) continue;

      const layout = comps.getNodeComponent(parent.id, "core.layout");

      if (!isFreeLayout(layout?.data.mode)) continue;

      const { offset } = comps.renderData(parent, "core.transform");

      x += offset.x;
      y += offset.y;
    }

    return { x, y };
  }

  function measure(nodes: Tree[]) {
    const s = scale();
    const offsets: Offsets = new Map();

    const rects = nodes.map((n): AlignRect => {
      const data = comps.renderData(n, "core.transform");
      const measured = document.getElementById(n.id)?.getBoundingClientRect();
      const size = {
        width:
          typeof data.size?.width === "number"
            ? data.size.width
            : ((measured?.width ?? 0) * s.x) / data.scale,
        height:
          typeof data.size?.height === "number"
            ? data.size.height
            : ((measured?.height ?? 0) * s.y) / data.scale,
      };
      const group = comps.groupOffset(n);
      const layer = layerOffset(n);
      const shift = visualShift(data.offset, size, data.scale);
      const offset = {
        x: group.x + layer.x + shift.x,
        y: group.y + layer.y + shift.y,
      };

      offsets.set(n.id, offset);

      return {
        id: n.id,
        left: data.position.x + offset.x,
        top: data.position.y + offset.y,
        width: size.width * data.scale,
        height: size.height * data.scale,
      };
    });

    return { rects, offsets };
  }

  const alignable = computed(() => alignableNodes(selectedNodes.value));
  const canAlign = computed(() => alignable.value.length >= 1);
  const canDistribute = computed(() => alignable.value.length >= 3);

  function bbox(rects: AlignRect[]): Frame {
    const left = Math.min(...rects.map((r) => r.left));
    const top = Math.min(...rects.map((r) => r.top));
    const right = Math.max(...rects.map((r) => r.left + r.width));
    const bottom = Math.max(...rects.map((r) => r.top + r.height));

    return { left, top, width: right - left, height: bottom - top };
  }

  function apply(
    next: Record<string, { left: number; top: number }>,
    offsets: Offsets,
  ) {
    for (const [id, pos] of Object.entries(next)) {
      const t = comps.getNodeComponent(id, "core.transform");
      const offset = offsets.get(id);

      if (!t || !offset) continue;

      deck.updateComponent(
        withData(t, {
          position: {
            ...t.data.position,
            x: pos.left - offset.x,
            y: pos.top - offset.y,
          },
        }),
      );
    }
  }

  function align(op: AlignOp) {
    const { rects, offsets } = measure(alignable.value);

    if (!rects.length) return;

    const frame =
      rects.length >= 2
        ? bbox(rects)
        : {
            left: 0,
            top: 0,
            width: canvasSize.value.width,
            height: canvasSize.value.height,
          };

    apply(alignPositions(rects, op, frame), offsets);
  }

  function distribute(axis: "h" | "v") {
    const { rects, offsets } = measure(alignable.value);

    if (rects.length < 3) return;

    apply(distributePositions(rects, axis), offsets);
  }

  return { align, distribute, canAlign, canDistribute };
}
