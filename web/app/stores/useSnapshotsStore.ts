export const useSnapshotsStore = defineStore("snapshots", () => {
  const { storage, cached, fresh, list, sign, store, open } =
    useSignedBucket("snapshots");

  const covers = ref<Record<string, string>>({});

  // Before the first listing every slide looks like it has no snapshot.
  const listed = (deck: string) =>
    cached.value.deck === deck && cached.value.at > 0;

  const objectName = (slides: string) => `${slides}.png`;

  function snapshotUrl(slides: string) {
    return cached.value.urls[objectName(slides)];
  }

  function coverUrl(deck: string) {
    return covers.value[deck];
  }

  async function fetchSnapshots(deck: string) {
    if (!deck) return;

    open(deck);

    if (fresh(deck)) return;

    const names = await list(deck);

    if (!names || cached.value.deck !== deck) return;

    const urls = await sign(
      deck,
      names.filter((name) => name.endsWith(".png")),
    );

    if (urls && cached.value.deck === deck) store(deck, urls);
  }

  async function fetchCovers(decks: { id: string; cover: string | null }[]) {
    const wanted = decks.flatMap((deck) =>
      deck.cover
        ? [[deck.id, `${deck.id}/${objectName(deck.cover)}`] as const]
        : [],
    );

    const signed = await signPaths(
      storage,
      wanted.map(([, path]) => path),
    );

    if (!signed) return;

    covers.value = Object.fromEntries(
      wanted.flatMap(([deck, path]) => {
        const url = signed.get(path);

        return url ? [[deck, url] as const] : [];
      }),
    );
  }

  async function refreshSnapshot(deck: string, slides: string) {
    if (deck !== cached.value.deck) return;

    const held =
      snapshotUrl(slides) ??
      (await sign(deck, [objectName(slides)]))?.[objectName(slides)];

    if (!held) return;

    const url = new URL(held);

    url.searchParams.set("t", String(Date.now()));

    cached.value.urls[objectName(slides)] = url.toString();
  }

  async function dropSnapshot(deck: string, slides: string) {
    const { error } = await storage.remove([`${deck}/${objectName(slides)}`]);

    if (error) return console.error(error);

    delete cached.value.urls[objectName(slides)];
  }

  return {
    listed,
    snapshotUrl,
    coverUrl,
    fetchSnapshots,
    fetchCovers,
    refreshSnapshot,
    dropSnapshot,
  };
});
