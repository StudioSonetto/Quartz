<template>
  <Transition name="placement">
    <div
      v-if="placing"
      data-snapshot-ignore
      class="placement"
      :class="{ 'placement-text': placing.type === 'core.text' }"
      @pointermove="onMove"
      @pointerdown.left.stop="onPress"
      @pointerleave="point = null"
    >
      <Transition name="placement">
        <div v-if="grid" class="placement-grid" :style="boxOf(grid)"></div>
      </Transition>
      <Transition name="placement">
        <div v-if="box" class="placement-box" :style="boxOf(box)">
          <span>
            {{ Math.round(box.width) }} × {{ Math.round(box.height) }}
          </span>
        </div>
      </Transition>
    </div>
  </Transition>
</template>

<style scoped lang="postcss">
.placement {
  @apply absolute inset-0 z-60 cursor-crosshair touch-none;

  &.placement-text {
    @apply cursor-text;
  }

  .placement-grid,
  .placement-box {
    @apply absolute pointer-events-none;
    @apply border-solid border-accent;
  }

  .placement-grid {
    @apply border-2 transition-all duration-150 ease-out motion-reduce:transition-none;
  }

  .placement-box {
    @apply border-1 bg-accent/10;

    span {
      @apply absolute top-full right-0 mt-1 px-1.5 py-0.5 border-rd;
      @apply bg-accent text-light-200 text-3 whitespace-nowrap;
    }
  }
}

.placement-enter-active,
.placement-leave-active {
  @apply transition-opacity duration-150 ease-out motion-reduce:transition-none;
}

.placement-leave-active {
  @apply pointer-events-none;
}

.placement-enter-from,
.placement-leave-to {
  @apply opacity-0;
}
</style>

<script setup lang="ts">
type Point = { x: number; y: number };

const DRAG_START = 4;

const deck = useDeckStore();
const { currentTree } = storeToRefs(deck);
const atelier = useAtelierStore();
const { canvasSize } = storeToRefs(atelier);
const history = useHistoryStore();
const { canvasRect, findRenderEl } = useCanvasScale();
const { getNodeComponent } = useNodeComponents();
const { nodeUnderPoint } = useAssetDrag();
const { start } = usePointerDrag();

const point = ref<Point | null>(null);
const drawn = ref<Rect | null>(null);
const grid = ref<Rect | null>(null);

const placing = computed(() =>
  currentTree.value && !isEmptyTree(currentTree.value)
    ? getNodeType(atelier.activeTool as NodeType)
    : undefined,
);

const box = computed<Rect | null>(() => {
  if (drawn.value) return drawn.value;
  if (!placing.value || !point.value || grid.value) return null;

  const size = defaultNodeSize(placing.value.type);

  if (!size) return null;

  const { x, y } = toCanvas(point.value, size);

  return { left: x, top: y, ...size };
});

watch(placing, () => {
  point.value = drawn.value = grid.value = null;
});

function boxOf({ left, top, width, height }: Rect) {
  const { width: w, height: h } = canvasSize.value;

  return {
    left: `${(left / w) * 100}%`,
    top: `${(top / h) * 100}%`,
    width: `${(width / w) * 100}%`,
    height: `${(height / h) * 100}%`,
  };
}

const toCanvas = (at: Point, size: { width: number; height: number } | null) =>
  dropPosition(
    at,
    findRenderEl()!.getBoundingClientRect(),
    canvasSize.value,
    size,
  );

function gridUnder({ x, y }: Point, type: NodeType) {
  for (const node of ancestors(nodeUnderPoint(x, y)))
    if (
      canContain(node.type, type) &&
      !isNodeLocked(node) &&
      getNodeComponent(node.id, "core.layout")?.data.mode === "grid"
    )
      return node;
}

function onMove(event: PointerEvent) {
  if (drawn.value || !placing.value) return;

  point.value = { x: event.clientX, y: event.clientY };

  const target = gridUnder(point.value, placing.value.type);
  const el =
    target &&
    (target.path === ROOT_PATH
      ? findRenderEl()
      : document.getElementById(target.id));

  grid.value = el ? canvasRect(el) : null;
}

function onPress(event: PointerEvent) {
  const def = placing.value;

  if (!def) return;

  const from = { x: event.clientX, y: event.clientY };
  const parentId = (gridUnder(from, def.type) ?? currentTree.value!).id;
  const a = toCanvas(from, null);

  start(
    null,
    ({ clientX: x, clientY: y }) => {
      if (!drawn.value && Math.hypot(x - from.x, y - from.y) < DRAG_START)
        return;

      const b = toCanvas({ x, y }, null);

      drawn.value = {
        left: Math.min(a.x, b.x),
        top: Math.min(a.y, b.y),
        width: Math.max(1, Math.abs(a.x - b.x)),
        height: Math.max(1, Math.abs(a.y - b.y)),
      };
    },
    () => {
      if (placing.value !== def) return;

      const rect = drawn.value;

      if (rect)
        add(def, {
          parentId,
          position: { x: rect.left, y: rect.top },
          size: { width: rect.width, height: rect.height },
        });
      else
        add(def, {
          parentId,
          position: toCanvas(from, defaultNodeSize(def.type)),
        });
    },
  );
}

async function add(
  def: NodeTypeDef,
  options?: Parameters<typeof deck.createNode>[2],
) {
  const endAdd = history.begin(`Add ${def.label}`);

  try {
    const id = deck.createNode(def.label, def.type, { ...options, seed: true });

    atelier.setActiveTool("select");

    if (!id) return;
    if (def.type === "core.text") editNewText(id);

    await def.onCreate?.(id, options?.size);
  } finally {
    endAdd();
  }
}

useEventListener(window, "keydown", (event: KeyboardEvent) => {
  if (event.key !== "Enter" || event.repeat || event.defaultPrevented) return;
  if (!placing.value || isEditableTarget(event.target)) return;

  const button = (event.target as Element).closest?.("button");

  if (button && button.getAttribute("aria-pressed") !== "true") return;

  event.preventDefault();
  add(placing.value);
});
</script>
