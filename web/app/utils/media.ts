export const videoMs = (video: HTMLVideoElement) =>
  Number.isFinite(video.duration) ? Math.round(video.duration * 1000) : 0;

export function mediaTime(
  t: number,
  { start, duration, loop }: Pick<MediaTiming, "start" | "duration" | "loop">,
) {
  const local = t - start;

  if (local < 0 || duration <= 0) return { at: 0, running: false };
  if (loop) return { at: local % duration, running: true };

  return { at: Math.min(local, duration), running: local < duration };
}

const META_TIMEOUT_MS = 15_000;

// Resolves null on error or timeout, so callers holding an undo group never hang.
export function loadMediaMeta(
  url: string,
  name: string,
): Promise<{ width: number; height: number; duration: number } | null> {
  return new Promise((resolve) => {
    const video =
      assetKind(name) === "video" ? document.createElement("video") : null;

    const done = (meta: Awaited<ReturnType<typeof loadMediaMeta>>) => {
      clearTimeout(timer);
      resolve(meta);
      video?.removeAttribute("src");
      video?.load();
    };
    const timer = setTimeout(() => done(null), META_TIMEOUT_MS);

    if (video) {
      video.preload = "metadata";
      video.onloadedmetadata = () =>
        done({
          width: video.videoWidth,
          height: video.videoHeight,
          duration: videoMs(video),
        });
      video.onerror = () => done(null);
      video.src = url;

      return;
    }

    const img = new Image();

    img.onload = () =>
      done({ width: img.naturalWidth, height: img.naturalHeight, duration: 0 });
    img.onerror = () => done(null);
    img.src = url;
  });
}

// The length arrives later, from the element that plays it (saveMediaLength).
export function applyMedia(
  components: ComponentModel[],
  field: string,
  name: string,
  extra: Record<string, unknown> = {},
) {
  const { updateComponent, getNodeAsTree } = useDeckStore();
  const nodes = components.flatMap((c) => getNodeAsTree(c.node) ?? []);

  if (useSharedStore().loading(nodes)) return Promise.resolve(null);

  for (const component of components)
    updateComponent(
      withData(component, { ...extra, [field]: name, duration: 0 }),
    );

  const url = useAssetsStore().mediaUrl(name);

  return url ? loadMediaMeta(url, name) : Promise.resolve(null);
}

export function saveMediaLength(node: string, type: ComponentType, ms: number) {
  const { getNodeComponent, getStoredComponent } = useNodeComponents();
  const { updateComponent, updateStored } = useDeckStore();
  const stored = getStoredComponent(node, type);
  const shown = getNodeComponent(node, type);

  if (!stored || !shown || shown.data.duration === ms) return;

  const changes = stateChanges(type, stored.data, shown.data) ?? {};
  const isOwn =
    "duration" in changes ||
    Object.values(changes).some((v) => assetKind(String(v)) === "video");

  useHistoryStore().untracked(() =>
    isOwn
      ? updateComponent(withData(shown, { duration: ms }))
      : updateStored(withData(stored, { duration: ms })),
  );
}
