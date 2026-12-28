<template>
  <div
    :class="isGridChild ? 'contents' : 'group-layer'"
    ref="container"
    :data-node="props.node.id"
    :style="layerStyle"
    @click="onClick"
    @mouseenter="enter(props.node)"
    @mouseleave="leave(props.node)"
  >
    <div
      v-if="!presenting"
      ref="border"
      :id="props.node.id"
      class="group-border"
      :class="{ 'group-border-locked': locked }"
      :style="borderStyle"
      :tabindex="0"
      @click="onSelect"
      @mousedown="onSelect"
      @mouseover="onMouseOver"
      @mouseleave="clearHover"
      @contextmenu="!locked && openCommandMenu($event, 'node')"
      @keydown.esc="clear"
    ></div>
    <AtelierRenderElement
      v-for="child in props.node.children"
      :key="keys.get(child.id)"
      :node="child"
    />
  </div>
</template>

<style scoped lang="postcss">
.group-layer {
  @apply absolute w-full h-full pointer-events-none;

  & > :deep(*) {
    @apply pointer-events-auto;
  }

  & > :deep(.group-layer) {
    @apply pointer-events-none;
  }
}

.group-border {
  @apply absolute transform-origin-top-left border-rd;

  &.group-border-locked {
    @apply pointer-events-none;
  }
}
</style>

<script setup lang="ts">
const { updateComponent } = useDeckStore();
const {
  getNodeComponent,
  renderData,
  isGridChild: isNodeGridChild,
} = useNodeComponents();

const atelier = useAtelierStore();
const { setIsDragging, setHovered } = atelier;
const { hoveredNodeId } = storeToRefs(atelier);

const presenting = inject(presentingKey, ref(false));
const { fire, enter, leave } = useEventDispatch();

const { canvasRect, renderRoot, scale } = useCanvasScale();
const { begin, apply } = inject(snappingKey)!;

const move = useHistoryGesture("Move");

useEventListener(window, "pointercancel", () => move.stop());

const props = defineProps<{
  node: Tree;
}>();

const keys = computed(() =>
  elementKeys(props.node.children, presenting.value),
);

const locked = computed(() => isNodeLocked(props.node));

const container = useTemplateRef<HTMLElement>("container");
const border = useTemplateRef<HTMLElement>("border");

const isGridChild = computed(() => isNodeGridChild(props.node));

watch(
  () => props.node,
  (node, before) => {
    if (node.id === before.id) return;

    leave(before);

    if (container.value?.matches(":hover")) enter(node);
  },
  { flush: "post" },
);

const renderScale = inject(
  renderScaleKey,
  computed(() => 1),
);

const layerStyle = computed(() => {
  if (isGridChild.value) return undefined;

  const { position, offset, opacity } = renderData(
    props.node,
    "core.transform",
  );

  return groupLayerStyle(position, offset, opacity, renderScale.value);
});

const bounds = ref<{
  left: number;
  top: number;
  width: number;
  height: number;
} | null>(null);

function computeBounds() {
  const render = renderRoot.value;

  if (!render) return;

  const base = (isGridChild.value ? render : container.value) ?? render;
  const renderRect = base.getBoundingClientRect();

  let minLeft = Infinity;
  let minTop = Infinity;
  let maxRight = -Infinity;
  let maxBottom = -Infinity;

  props.node.children.forEach((child) => {
    const el = document.getElementById(child.id);

    if (!el) return;

    const rect = el.getBoundingClientRect();

    if (rect.width === 0 && rect.height === 0) return;

    minLeft = Math.min(minLeft, rect.left);
    minTop = Math.min(minTop, rect.top);
    maxRight = Math.max(maxRight, rect.right);
    maxBottom = Math.max(maxBottom, rect.bottom);
  });

  if (minLeft === Infinity) {
    bounds.value = null;

    return;
  }

  bounds.value = {
    left: ((minLeft - renderRect.left) / renderRect.width) * 100,
    top: ((minTop - renderRect.top) / renderRect.height) * 100,
    width: ((maxRight - minLeft) / renderRect.width) * 100,
    height: ((maxBottom - minTop) / renderRect.height) * 100,
  };
}

const borderStyle = computed(() => {
  if (!bounds.value) return { display: "none" };

  return {
    left: `${bounds.value.left}%`,
    top: `${bounds.value.top}%`,
    width: `${bounds.value.width}%`,
    height: `${bounds.value.height}%`,
  };
});

let rafId = 0;

function scheduleBounds() {
  if (presenting.value || rafId) return;

  rafId = requestAnimationFrame(() => {
    rafId = 0;
    computeBounds();
  });
}

useMutationObserver(container, scheduleBounds, {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: ["style"],
  characterData: true,
});

useResizeObserver(renderRoot, scheduleBounds);

onMounted(() => nextTick(computeBounds));

onUnmounted(() => {
  if (rafId) cancelAnimationFrame(rafId);

  clearHover();
});

const { x, y, isDragging } = useDraggable(border, { exact: true });

const startPositions = ref<Map<string, { x: number; y: number }> | null>(null);
const startDrag = ref<{ x: number; y: number } | null>(null);

let movable: Tree[] = [];
let startBox: Rect | null = null;

const throttle = useFrameThrottle();

watchThrottled(
  [x, y],
  ([newX, newY]) => {
    if (!isDragging.value) return;

    if (!startPositions.value || !startDrag.value) {
      movable = flattenTree(props.node).filter((n) => n.type !== "core.group");

      const snapshot = new Map<string, { x: number; y: number }>();

      movable.forEach((node) => {
        const transform = getNodeComponent(node.id, "core.transform");

        if (!transform) return;

        if (anyBound(transform.data, ["position.x", "position.y"])) return;

        const { position } = renderData(node, "core.transform");

        snapshot.set(node.id, { x: position.x, y: position.y });
      });

      startPositions.value = snapshot;
      startDrag.value = { x: newX, y: newY };

      startBox = border.value && canvasRect(border.value);

      move.start();

      begin([props.node.id]);

      return;
    }

    const { x: scaleX, y: scaleY } = scale();

    let deltaX = (newX - startDrag.value.x) * scaleX;
    let deltaY = (newY - startDrag.value.y) * scaleY;

    if (startBox) {
      const snapped = apply({
        ...startBox,
        left: startBox.left + deltaX,
        top: startBox.top + deltaY,
      });

      deltaX = snapped.left - startBox.left;
      deltaY = snapped.top - startBox.top;
    }

    movable.forEach((node) => {
      const start = startPositions.value?.get(node.id);
      const transform = getNodeComponent(node.id, "core.transform");

      if (!start || !transform) return;

      updateComponent(
        withData(transform, {
          position: {
            ...transform.data.position,
            x: Math.round(start.x + deltaX),
            y: Math.round(start.y + deltaY),
          },
        }),
      );
    });
  },
  { throttle },
);

watch(isDragging, (newState) => {
  setIsDragging(newState);

  if (!newState) {
    startPositions.value = null;
    startDrag.value = null;
    startBox = null;
    movable = [];

    move.stop();
  }
});

const { selectFromEvent, clear } = useNodeSelection();

function onSelect(event: MouseEvent) {
  selectFromEvent(props.node, event);
}

function onClick(event: MouseEvent) {
  if (!presenting.value) return;

  if (fire(props.node, "click")) event.stopPropagation();
}

function onMouseOver(event: MouseEvent) {
  if (presenting.value || locked.value) return;

  event.stopPropagation();

  setHovered(props.node.id);
}

function clearHover() {
  if (hoveredNodeId.value === props.node.id) setHovered(null);
}
</script>
