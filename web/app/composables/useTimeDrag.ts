const EDGE_SPEED = 0.1;
const SNAP_PX = 6;

export const timeSnapping = ref(true);

export const SNAP_TARGETS: InjectionKey<() => number[]> = Symbol("snap");

export function useTimeDrag() {
  const { start } = usePointerDrag();
  const { view, pan } = usePlayhead();
  const { release } = useHistoryStore();
  const targets = inject(SNAP_TARGETS, () => []);

  return function startTimeDrag(
    event: PointerEvent,
    box: DOMRect,
    onTime: (t: number) => void,
    {
      label,
      onEnd,
      skip,
      grab = 0,
    }: {
      label?: string;
      onEnd?: () => void;
      skip?: () => number[];
      grab?: number;
    } = {},
  ) {
    let x = event.clientX;

    if (!label) release();

    const update = () => {
      const t = timeAtPointer(box, x, view) - grab;
      const skipped = skip?.() ?? [];
      const near = targets().filter((target) => !skipped.includes(target));

      onTime(
        timeSnapping.value
          ? snapTime(t, near, (SNAP_PX / box.width) * view.span)
          : t,
      );
    };

    start(
      label ?? null,
      (e) => {
        x = e.clientX;
        update();
      },
      onEnd,
      () => {
        const over = Math.min(x - box.left, 0) + Math.max(x - box.right, 0);

        if (!over) return;

        pan(((over * view.span) / box.width) * EDGE_SPEED);
        update();
      },
    );

    return update;
  };
}
