<template>
  <Transition name="fade-fast">
    <div
      v-if="box"
      data-snapshot-ignore
      class="handles"
      :style="{
        left: `${box.left + box.width / 2}px`,
        top: `${box.top + box.height / 2}px`,
        width: `${box.size.width}px`,
        height: `${box.size.height}px`,
        transform: `translate(-50%, -50%) rotate(${box.angle}deg)`,
        '--angle': `${box.angle}deg`,
      }"
    >
      <template v-if="canResize">
        <div
          v-for="h in resizeHandles"
          :key="h.pos"
          class="handle"
          :class="`h-${h.pos}`"
          @pointerdown.stop.prevent="startResize(h, $event)"
        ></div>
      </template>
      <div
        v-if="canRotate"
        class="handle rotate"
        @pointerdown.stop.prevent="startRotate($event)"
      ></div>
      <svg
        v-if="ratioGuide"
        class="ratio-guide"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        <line
          x1="0"
          y1="0"
          x2="100"
          y2="100"
          vector-effect="non-scaling-stroke"
        />
      </svg>
      <Transition name="fade-fast">
        <div v-if="readout" class="readout">{{ readout }}</div>
      </Transition>
    </div>
  </Transition>
</template>

<style scoped lang="postcss">
.handles {
  @apply absolute z-50 pointer-events-none;

  .handle {
    @apply absolute w-2.5 h-2.5 bg-light-200 outline outline-1 outline-accent;
    @apply pointer-events-auto -translate-x-1/2 -translate-y-1/2;

    rotate: calc(-1 * var(--angle, 0deg));
  }

  .h-nw {
    @apply left-0 top-0;
  }

  .h-n {
    @apply left-1/2 top-0;
  }

  .h-ne {
    @apply left-full top-0;
  }

  .h-e {
    @apply left-full top-1/2;
  }

  .h-se {
    @apply left-full top-full;
  }

  .h-s {
    @apply left-1/2 top-full;
  }

  .h-sw {
    @apply left-0 top-full;
  }

  .h-w {
    @apply left-0 top-1/2;
  }

  .rotate {
    @apply left-1/2 -top-6 rounded-full;
  }

  .ratio-guide {
    @apply w-full h-full;

    line {
      @apply stroke-accent stroke-width-[1] stroke-dash-6;
    }
  }

  .readout {
    @apply absolute left-1/2 top-full;
    @apply px-1.5 py-0.5 border-rd bg-accent text-light-200 ui-text-3;
    @apply translate-x-[-50%] translate-y-[12px];
    @apply whitespace-nowrap;

    rotate: calc(-1 * var(--angle, 0deg));
  }
}
</style>

<script setup lang="ts">
type Pos = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

const resizeHandles: { pos: Pos; dx: number; dy: number }[] = [
  { pos: "nw", dx: -1, dy: -1 },
  { pos: "n", dx: 0, dy: -1 },
  { pos: "ne", dx: 1, dy: -1 },
  { pos: "e", dx: 1, dy: 0 },
  { pos: "se", dx: 1, dy: 1 },
  { pos: "s", dx: 0, dy: 1 },
  { pos: "sw", dx: -1, dy: 1 },
  { pos: "w", dx: -1, dy: 0 },
];

const RESIZE_WRITES = [
  "size.width",
  "size.height",
  "position.x",
  "position.y",
] as const;

const deck = useDeckStore();
const { soleSelected } = storeToRefs(deck);
const { updateComponent, updateWithContent } = deck;
const snapping = inject(snappingKey)!;
const { getNodeComponent, renderData } = useNodeComponents();
const { setState } = useAnimationState();
const { scale } = useCanvasScale();

const { rects, measure: computeBox } = inject(nodeRectsKey)!;

const box = computed(() => {
  const node = soleSelected.value;

  if (!node || node.path === "root") return null;

  return rects.value.get(node.id) ?? null;
});

function transformOf(node: Tree) {
  return getNodeComponent(node.id, "core.transform");
}

const selectedTransform = computed(() => {
  const node = soleSelected.value;

  return node ? transformOf(node)?.data : undefined;
});

const handles = computed(() => {
  const node = soleSelected.value;

  return node ? getNodeType(node.type)?.handles : undefined;
});

const locked = computed(() => isNodeLocked(soleSelected.value));

const editingPath = computed(() => isNodeEditing(soleSelected.value));

const canResize = computed(() => {
  if (locked.value || editingPath.value) return false;

  if (handles.value?.resize) return true;

  const node = soleSelected.value;

  if (node && getNodeType(node.type)?.sizing === "derived") return false;

  const data = selectedTransform.value;

  return !!data && !anyBound(data, RESIZE_WRITES);
});

const canRotate = computed(() => {
  if (locked.value || editingPath.value) return false;

  if (handles.value?.rotate) return true;

  const data = selectedTransform.value;

  return !!data && !isBound(data, "rotation");
});

const readout = ref<string | null>(null);
const ratioGuide = ref(false);

const { start } = usePointerDrag();

const startPointerDrag = (
  label: string,
  onMove: (ev: PointerEvent) => void,
  onEnd?: () => void,
) =>
  start(
    label,
    onMove,
    () => {
      readout.value = null;
      ratioGuide.value = false;
      onEnd?.();
    },
    computeBox,
  );

function startResize(h: { dx: number; dy: number }, e: PointerEvent) {
  const node = soleSelected.value;

  if (!node) return;

  if (e.ctrlKey && canRotate.value) return startRotate(e);

  if (handles.value?.resize && box.value) {
    const gesture = handles.value.resize(
      node,
      { x: h.dx, y: h.dy },
      { ...box.value },
    );

    if (gesture) {
      const originX = e.clientX;
      const originY = e.clientY;

      return startPointerDrag(
        "Resize",
        (ev) => {
          gesture.move(ev.clientX - originX, ev.clientY - originY);

          readout.value = gesture.readout?.() ?? null;
        },
        () => gesture.end?.(),
      );
    }
  }

  const contents = handles.value?.scaleContents?.(node);

  if (contents) setState(node.id, BASE_STATE);

  const transform = transformOf(node);

  if (!transform) return;

  if (anyBound(transform.data, RESIZE_WRITES)) return;

  const el = document.getElementById(node.id);

  if (!el) return;

  const drawn = renderData(node, "core.transform");

  const s = scale();
  const u = drawn.scale || 1;
  const rad = ((drawn.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const write = contents ? updateWithContent : updateComponent;

  const { width, height } = drawn.size;
  const startW = contents && width !== "auto" ? width : el.offsetWidth;
  const startH = contents && height !== "auto" ? height : el.offsetHeight;
  const startX = e.clientX;
  const startY = e.clientY;

  const wc0 = startW * u;
  const hc0 = startH * u;

  const ax = (-h.dx * wc0) / 2;
  const ay = (-h.dy * hc0) / 2;
  const offset = drawn.offset ?? { x: 0, y: 0 };
  const centre = visualCentre(drawn.position, offset, {
    width: startW,
    height: startH,
  });
  const anchorX = centre.x + (ax * cos - ay * sin);
  const anchorY = centre.y + (ax * sin + ay * cos);

  snapping.begin([node.id]);

  startPointerDrag(
    "Resize",
    (ev) => {
      const dx = (ev.clientX - startX) * s.x;
      const dy = (ev.clientY - startY) * s.y;

      const localX = dx * cos + dy * sin;
      const localY = -dx * sin + dy * cos;

      let sizeW =
        h.dx !== 0
          ? Math.max(1, Math.round(startW + (localX * h.dx) / u))
          : startW;
      let sizeH =
        h.dy !== 0
          ? Math.max(1, Math.round(startH + (localY * h.dy) / u))
          : startH;

      const keepRatio = ev.shiftKey && startW > 0 && startH > 0;

      ratioGuide.value = keepRatio;

      if (keepRatio) {
        const byWidth =
          h.dy === 0 || (h.dx !== 0 && sizeW / startW >= sizeH / startH);

        if (byWidth) sizeH = Math.max(1, Math.round((sizeW * startH) / startW));
        else sizeW = Math.max(1, Math.round((sizeH * startW) / startH));
      }

      if (!rad && !keepRatio) {
        const box = {
          left: anchorX + ((h.dx - 1) * sizeW * u) / 2,
          top: anchorY + ((h.dy - 1) * sizeH * u) / 2,
          width: sizeW * u,
          height: sizeH * u,
        };

        const snapped = snapping.applyEdges(
          {
            x: h.dx !== 0 ? anchorX + h.dx * sizeW * u : undefined,
            y: h.dy !== 0 ? anchorY + h.dy * sizeH * u : undefined,
          },
          box,
        );

        if (snapped.x != null)
          sizeW = Math.max(1, Math.round(((snapped.x - anchorX) * h.dx) / u));

        if (snapped.y != null)
          sizeH = Math.max(1, Math.round(((snapped.y - anchorY) * h.dy) / u));
      }

      const wc = sizeW * u;
      const hc = sizeH * u;

      const nax = (-h.dx * wc) / 2;
      const nay = (-h.dy * hc) / 2;
      const cx = anchorX - (nax * cos - nay * sin);
      const cy = anchorY - (nax * sin + nay * cos);

      const current = transformOf(node);

      if (!current) return;

      const at = positionAt({ x: cx, y: cy }, offset, {
        width: sizeW,
        height: sizeH,
      });
      const size = { ...current.data.size };

      if (h.dx !== 0 || keepRatio) size.width = sizeW;
      if (h.dy !== 0 || keepRatio) size.height = sizeH;

      write(
        withData(current, {
          size,
          position: {
            ...current.data.position,
            x: Math.round(at.x),
            y: Math.round(at.y),
          },
        }),
      );

      readout.value = [
        (h.dx || keepRatio) && sizeW,
        (h.dy || keepRatio) && sizeH,
      ]
        .filter(Boolean)
        .join(" x ");

      contents?.move(sizeW / startW, sizeH / startH);
    },
    () => contents?.end?.(),
  );
}

function startRotate(e: PointerEvent) {
  const node = soleSelected.value;

  if (!node) return;

  const element = document.getElementById(node.id);

  if (!element) return;

  const rect = element.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  let previous = Math.atan2(e.clientY - cy, e.clientX - cx);
  let total = 0;

  const sample = (ev: PointerEvent) => {
    const now = Math.atan2(ev.clientY - cy, ev.clientX - cx);
    let step = now - previous;

    if (step > Math.PI) step -= 2 * Math.PI;
    else if (step < -Math.PI) step += 2 * Math.PI;

    previous = now;
    total += step;
  };

  const degrees = () => (total * 180) / Math.PI;

  const listen = () => useEventListener(window, "pointermove", sample);

  if (handles.value?.rotate) {
    const gesture = handles.value.rotate(node);

    if (!gesture) return;

    const stopSampling = listen();

    return startPointerDrag(
      "Rotate",
      () => {
        gesture.move(degrees());

        const delta = Math.round(degrees());

        readout.value =
          gesture.readout?.() ?? `${delta > 0 ? "+" : ""}${delta}°`;
      },
      () => {
        stopSampling();
        gesture.end?.();
      },
    );
  }

  const transform = transformOf(node);

  if (!transform) return;

  if (isBound(transform.data, "rotation")) return;

  const startRotation = renderData(node, "core.transform").rotation ?? 0;

  const stopSampling = listen();

  startPointerDrag(
    "Rotate",
    () => {
      const current = transformOf(node);

      if (!current) return;

      const rotation = wrapAngle(Math.round(startRotation + degrees()));

      readout.value = `${rotation}°`;

      updateComponent(withData(current, { rotation }));
    },
    stopSampling,
  );
}
</script>
