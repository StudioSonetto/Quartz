import {
  type Context,
  type Options,
  createContext,
  destroyContext,
  domToCanvas,
} from "modern-screenshot";

// The capture is a pixel or so off `width` after rounding; this pins it exactly.
function toBlob(captured: HTMLCanvasElement, width: number, type: string) {
  const output = document.createElement("canvas");

  output.width = width;
  output.height = Math.round((width * captured.height) / captured.width);

  output
    .getContext("2d")!
    .drawImage(captured, 0, 0, output.width, output.height);

  return new Promise<Blob>((resolve, reject) =>
    output.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Canvas too large"))),
      type,
    ),
  );
}

export function useSnapshot() {
  const client = useSupabaseClient();

  const { findRenderEl } = useCanvasScale();

  const { currentSlides, currentTree } = storeToRefs(useDeckStore());

  const { refreshSnapshot, dropSnapshot } = useSnapshotsStore();

  const render = async (
    width: number,
    {
      type = "image/png",
      still = () => true,
      onClone,
    }: { type?: string; still?: () => boolean; onClone?: () => void } = {},
  ) => {
    const el = findRenderEl();
    const tree = currentTree.value;

    if (!el || !tree || isEmptyTree(tree)) return;

    const nodes = flattenTree(tree);
    const deadline = AbortSignal.timeout(15000);

    await Promise.race([
      Promise.all([
        document.fonts.ready,
        ...[...el.querySelectorAll("img")].map((img) =>
          img.decode().catch(() => {}),
        ),
        ...nodes.map((node) =>
          Promise.resolve()
            .then(() => getNodeType(node.type)?.ready?.(node.id))
            .catch(() => {}),
        ),
      ]),
      new Promise((resolve) => deadline.addEventListener("abort", resolve)),
    ]);

    await nextTick();
    await document.fonts.ready;

    if (currentTree.value !== tree || !still()) return;

    const rect = el.getBoundingClientRect();

    const scale = snapshotScale(rect, width);

    if (!scale) return;

    const restores: (() => void)[] = [];
    const restoreAll = () => restores.splice(0).forEach((r) => r());

    const options: Options = {
      scale,
      // The default 30 s holds every capture on a video that already errored.
      timeout: 15000,
      filter: (node: Node) =>
        !(node instanceof Element && node.hasAttribute("data-snapshot-ignore")),
      style: { borderRadius: "0px" },
      // Restored once cloned, not after the slower embed and paint, so the
      // live slide shows snapshot-only state as briefly as possible.
      onCloneNode: () => {
        restoreAll();
        onClone?.();
      },
    };

    try {
      // Context creation waits on every img and video; the snapshot hooks
      // change the live slide, so they run only once that wait is over.
      const context = await contextFor(el, options);

      for (const node of nodes) {
        const restore = getNodeType(node.type)?.snapshot?.(node.id);

        if (restore) restores.push(restore);
      }

      const captured = await domToCanvas(context);

      // Left the page mid-capture: a detached element paints blank.
      if (!el.isConnected) return;

      return toBlob(captured, width, type);
    } finally {
      restoreAll();
    }
  };

  // Set while batching: captures share one context, whose size is fixed at
  // creation, so a resized render rebuilds it.
  type Batch = { context?: Context<HTMLElement> };

  let batched: Batch | null = null;

  const contextFor = async (el: HTMLElement, options: Options) => {
    if (!batched) return createContext(el, { ...options, autoDestruct: true });

    const cached = batched.context;

    if (cached?.node === el && cached.scale === options.scale) {
      cached.onCloneNode = options.onCloneNode!;

      return cached;
    }

    if (cached) destroyContext(cached);

    return (batched.context = await createContext(el, options));
  };

  const batch = async <T>(job: () => Promise<T>) => {
    const current: Batch = (batched = {});

    try {
      return await job();
    } finally {
      if (current.context) destroyContext(current.context);

      batched = null;
    }
  };

  // False when nothing was captured, e.g. the slide or its look changed.
  const capture = async (
    still = () => true,
    onClone?: () => void,
  ): Promise<boolean> => {
    const slides = currentSlides.value;
    const tree = currentTree.value;

    if (!slides || !tree) return false;

    if (isEmptyTree(tree)) {
      await dropSnapshot(slides.deck, slides.id);

      return true;
    }

    const blob = await render(SNAPSHOT_WIDTH, { still, onClone });

    if (!blob || !still()) return false;

    const { error } = await client.storage
      .from("snapshots")
      .upload(`${slides.deck}/${slides.id}.png`, blob, {
        upsert: true,
        contentType: "image/png",
        cacheControl: "31536000",
      });

    if (error) throw error;

    await refreshSnapshot(slides.deck, slides.id);

    return true;
  };

  return {
    capture,
    render,
    batch,
  };
}
