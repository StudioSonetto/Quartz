<template>
  <component
    v-if="render?.component"
    :is="render.component"
    :node="props.node"
  />
  <Component
    v-else-if="render?.element"
    :is="render.element"
    :key="`${props.node.path}:${saves}`"
    :style="[elementStyle]"
    :id="props.node.id"
    :data-node="props.node.id"
    :class="{ root: props.node.path === ROOT_PATH }"
    ref="element"
    class="element"
    :tabindex="0"
    :contenteditable="editing ? 'true' : 'false'"
    @click="onClick"
    @mousedown="onSelect"
    @mouseenter="onHover"
    @mouseover="onMouseOver"
    @mousemove="onPointerMove"
    @mouseleave="clearHover"
    @dblclick="onDoubleClick"
    @blur="saveEditing"
    @contextmenu="onContextMenu"
    @keydown="onKeydown"
    @paste="editInsert"
    @drop="editInsert"
    ><component
      v-if="render.inner"
      :is="render.inner.component"
      v-bind="render.inner.props"
    /><AtelierRenderPaint v-if="render.paint" :paint="render.paint" /><template
      v-if="Array.isArray(render.content)"
      ><span
        v-for="(span, index) in render.content"
        :key="index"
        :data-run="index"
        :style="span.style"
        class="text-run"
        >{{ span.text }}</span
      ></template
    ><template v-else>{{ render.content }}</template
    ><AtelierRenderElement
      v-for="child in props.node.children"
      :key="child.id"
      :node="child"
    />
  </Component>
</template>

<style scoped lang="postcss">
.element {
  @apply absolute transform-origin-top-left border-rd;
}

.element[contenteditable="false"] .text-run {
  @apply pointer-events-none;
}
</style>

<script setup lang="ts">
const { resolveRender } = useElementRenderer();
const deck = useDeckStore();
const { updateComponent } = deck;
const {
  getNodeComponent,
  renderData,
  isGridChild: isNodeGridChild,
} = useNodeComponents();

const atelier = useAtelierStore();
const { setIsDragging, setHovered } = atelier;
const { hoveredNodeId } = storeToRefs(atelier);

const presenting = inject(presentingKey, ref(false));
const { fire } = useEventDispatch();

const { canvasRect, scale } = useCanvasScale();
const { begin, apply, end } = inject(snappingKey)!;

const history = useHistoryStore();
const move = useHistoryGesture("Move");

useEventListener(window, "pointercancel", () => move.stop());

const element = useTemplateRef<HTMLElement>("element");

const props = defineProps<{
  node: Tree;
}>();

const isGridChild = computed(() => isNodeGridChild(props.node));

const parentIsRoot = computed(() => props.node.parent?.path === ROOT_PATH);

const locked = computed(() => presenting.value || isNodeLocked(props.node));

const navigate = getNodeType(props.node.type)?.navigate;

if (navigate)
  useNavigateGesture(
    navigate,
    () => props.node,
    element,
    () => !presenting.value && isNodeLocked(props.node),
    () => presenting.value,
  );

const {
  editing,
  saves,
  editable,
  start: startEditing,
  save: saveEditing,
  keydown: editKeydown,
  insert: editInsert,
} = useInlineTextEdit(
  () => props.node,
  () => element.value,
);

function onDoubleClick(event: MouseEvent) {
  if (presenting.value || locked.value) return;

  if (!editing.value && editable()) startEditing(event);
}

function onKeydown(event: KeyboardEvent) {
  editKeydown(event);

  if (event.defaultPrevented) return;

  switch (event.key) {
    case "Escape":
      event.preventDefault();

      if (editing.value) {
        saveEditing();

        atelier.textSelection = null;
      } else clear();

      return;
    case "ArrowUp":
      return nudge(0, -1, event);
    case "ArrowDown":
      return nudge(0, 1, event);
    case "ArrowLeft":
      return nudge(-1, 0, event);
    case "ArrowRight":
      return nudge(1, 0, event);
  }
}

const isMounted = ref(false);

let gesture: {
  drag: DragGesture;
  box: Rect;
  origin: { x: number; y: number };
  scale: { x: number; y: number };
  moved: boolean;
} | null = null;

const { x, y, isDragging } = useDraggable(element, {
  exact: true,
  disabled: computed(() => editing.value || atelier.activeTool !== "select"),
  onStart: (position, event) => {
    if (presenting.value) return;

    const drag = getNodeType(props.node.type)?.drag?.(props.node, event);

    if (!drag) return;

    if (isNodeLocked(deck.getNodeAsTree(drag.node))) return;

    const el = document.getElementById(drag.node);
    const box = el && canvasRect(el);

    if (!box) return;

    gesture = {
      drag,
      box,
      origin: { x: event.clientX - position.x, y: event.clientY - position.y },
      scale: scale(),
      moved: false,
    };

    move.start();
    begin([drag.node]);
  },
});

function dragTarget(): Tree | undefined {
  if (locked.value) return;

  const node = isGridChild.value
    ? [...ancestors(props.node.parent)].find((n) => !isNodeGridChild(n))
    : props.node;

  if (!node || node.path === ROOT_PATH || isNodeLocked(node)) return;

  return node;
}

const dragStart = ref<{
  node: Tree;
  transform: { x: number; y: number };
  pointer: { x: number; y: number };
  box: Rect;
} | null>(null);

const throttle = useFrameThrottle();

watchThrottled(
  [x, y],
  ([newX, newY]) => {
    if (!isDragging.value) return;

    if (gesture) {
      const { drag, box, origin, scale: s } = gesture;

      gesture.moved = true;

      const snapped = apply({
        ...box,
        left: box.left + (newX - origin.x) * s.x,
        top: box.top + (newY - origin.y) * s.y,
      });

      return drag.move(
        (snapped.left - box.left) / s.x,
        (snapped.top - box.top) / s.y,
      );
    }

    if (!dragStart.value) {
      const node = dragTarget();
      const transform = node && getNodeComponent(node.id, "core.transform");

      if (!transform || anyBound(transform.data, ["position.x", "position.y"]))
        return;

      const el = document.getElementById(node.id);
      const box = el && canvasRect(el);

      if (!box) return;

      const { position } = renderData(node, "core.transform");

      dragStart.value = {
        node,
        transform: { x: position.x, y: position.y },
        pointer: { x: newX, y: newY },
        box,
      };

      // Handles follow what moves, not the grid child that was pressed.
      if (node !== props.node) select(node);

      move.start();
      begin([node.id]);

      return;
    }

    const { node, transform: startPos, pointer, box } = dragStart.value;
    const transform = getNodeComponent(node.id, "core.transform");

    if (!transform) return;

    const { x: scaleX, y: scaleY } = scale();

    const snapped = apply({
      ...box,
      left: box.left + (newX - pointer.x) * scaleX,
      top: box.top + (newY - pointer.y) * scaleY,
    });

    updateComponent(
      withData(transform, {
        position: {
          ...transform.data.position,
          x: Math.round(startPos.x + snapped.left - box.left),
          y: Math.round(startPos.y + snapped.top - box.top),
        },
      }),
    );
  },
  { throttle },
);

watch(isDragging, (newState) => {
  setIsDragging(newState);

  if (!newState) {
    if (gesture) {
      if (gesture.moved) gesture.drag.end?.();

      gesture = null;
    }

    dragStart.value = null;

    move.stop();
    end();
  }
});

const render = computed(() => {
  if (!isMounted.value) return;

  return resolveRender(props.node);
});

const elementStyle = computed(() => {
  const base = render.value?.style;

  let style = base;

  if (base && isGridChild.value) {
    const transform = renderData(props.node, "core.transform");
    const fills =
      transform.size.width === "auto" &&
      props.node.parent &&
      renderData(props.node.parent, "core.layout").fill;

    style = {
      ...base,
      position: "relative",
      left: "",
      top: "",
      transform: visualTransform({
        offset: transform.offset,
        rotation: transform.rotation,
        scale: transform.scale,
      }),
      ...(parentIsRoot.value && { zoom: "var(--render-scale)" }),
      ...(fills && { maxWidth: "100%" }),
    };
  }

  const def = getNodeType(props.node.type);
  const passThrough =
    isNodeLocked(props.node) &&
    def?.hitTest !== "contents" &&
    !presenting.value;

  if (passThrough) return { ...style, pointerEvents: "none" };

  return style;
});

const { select, selectFromEvent, clear } = useNodeSelection();
const marquee = inject(marqueeKey);
const { soleSelected } = storeToRefs(deck);

function onSelect(event: MouseEvent) {
  if (presenting.value) return;

  if (atelier.activeTool !== "select") return;

  if (editing.value) {
    event.stopPropagation();

    return;
  }

  atelier.textSelection = null;

  const picked = pickAt(event);

  const target = picked ?? props.node;

  if (selectFromEvent(target, event)) return;

  if (event.type === "mousedown") marquee?.begin?.(event);
}

function onContextMenu(event: MouseEvent) {
  if (editing.value) return event.stopPropagation();
  if (!locked.value) openCommandMenu(event, "node");
}

function onClick(event: MouseEvent) {
  if (!presenting.value) return onSelect(event);

  const picked = pickAt(event);

  if ((picked && fire(picked, "click")) || fire(props.node, "click"))
    event.stopPropagation();
}

const pickAt = (event: MouseEvent) =>
  getNodeType(props.node.type)?.pick?.(props.node, event);

// Picking a 3D object is a raycast, so a slide with no hover events skips it.
const hoverable = computed(() =>
  flattenTree(props.node).some((n) =>
    getNodeComponent(n.id, "core.event")?.data.handlers?.some(
      (h: EventHandler) => h.on === "hover",
    ),
  ),
);

function onHover() {
  if (presenting.value) fire(props.node, "hover");
}

const picked = ref<string | null>(null);

let pickFrame = 0;

function hoverTarget() {
  return picked.value ?? (locked.value ? null : props.node.id);
}

function onPointerMove(event: MouseEvent) {
  if (isDragging.value || pickFrame) return;
  if (!getNodeType(props.node.type)?.pick) return;
  if (presenting.value && !hoverable.value) return;

  pickFrame = requestAnimationFrame(() => {
    pickFrame = 0;

    const hit = pickAt(event);

    // A picked node has no element to enter, so moving onto it is its hover.
    if (presenting.value && hit && hit.id !== picked.value) fire(hit, "hover");

    picked.value = hit?.id ?? null;

    if (!presenting.value) setHovered(hoverTarget());
  });
}

function onMouseOver(event: MouseEvent) {
  if (presenting.value) return;

  event.stopPropagation();

  setHovered(hoverTarget());
}

function clearHover() {
  if (pickFrame) {
    cancelAnimationFrame(pickFrame);
    pickFrame = 0;
  }

  const mine = picked.value ?? props.node.id;

  picked.value = null;

  if (hoveredNodeId.value === mine) setHovered(null);
}

function nudge(dx: number, dy: number, event: KeyboardEvent) {
  if (
    editing.value ||
    locked.value ||
    atelier.activeTool !== "select" ||
    soleSelected.value?.id !== props.node.id ||
    isGridChild.value
  )
    return;

  event.preventDefault();
  event.stopPropagation();

  const step = event.shiftKey ? 10 : 1;
  const transform = getNodeComponent(props.node.id, "core.transform");

  if (!transform) return;

  if (anyBound(transform.data, ["position.x", "position.y"])) return;

  history.captureCurrent(`nudge:${props.node.id}`);

  const { position } = renderData(props.node, "core.transform");

  updateComponent(
    withData(transform, {
      position: {
        ...transform.data.position,
        x: position.x + dx * step,
        y: position.y + dy * step,
      },
    }),
  );
}

onUnmounted(clearHover);

onMounted(() => {
  isMounted.value = true;

  if (editing.value && !locked.value) startEditing();

  const def = getNodeType(props.node.type);

  if (def?.onMount) nextTick(() => def.onMount!(props.node.id));
});
</script>
