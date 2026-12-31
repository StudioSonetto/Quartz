const REFRESH_MS = 3000;
const CACHED_MS = 2500;
const TIMEOUT_MS = 10_000;

export const useVotesStore = defineStore("votes", () => {
  const apiFetch = useRequestFetch();
  const { openedDeck } = storeToRefs(useDeckStore());

  const tallies = ref<Record<string, Tally>>({});
  const own = useLocalStorage<{
    voter: string;
    mine: Record<string, OwnVote>;
  }>("poll-votes", { voter: "", mine: {} });

  const url = (deck: string) => `/api/decks/${deck}/votes`;
  const ownKey = (deck: string, poll: string) => `${deck}/${poll}`;

  const mineFor = (poll: string): OwnVote | undefined =>
    openedDeck.value
      ? own.value.mine[ownKey(openedDeck.value, poll)]
      : undefined;

  let asked = 0;
  let applied = 0;
  let wroteAt = 0;
  let loading: string | undefined;

  watch(openedDeck, () => {
    tallies.value = {};
  });

  function forgetReset(deck: string, next: Record<string, Tally>) {
    const prefix = ownKey(deck, "");

    for (const [key, vote] of Object.entries(own.value.mine)) {
      if (!key.startsWith(prefix)) continue;
      if (Date.now() - vote.at < CACHED_MS) continue;

      const tally = next[key.slice(prefix.length)];

      if (!tally?.voters || tally.since > vote.at) delete own.value.mine[key];
    }
  }

  async function load() {
    const deck = openedDeck.value;

    if (!deck || loading === deck || Date.now() - wroteAt < CACHED_MS) return;

    loading = deck;

    const turn = ++asked;

    const next = await apiFetch<Record<string, Tally>>(url(deck), {
      timeout: TIMEOUT_MS,
      retry: 0,
    }).catch(() => null);

    if (loading === deck) loading = undefined;

    if (!next || turn < applied || openedDeck.value !== deck) return;

    applied = turn;

    forgetReset(deck, next);

    if (!deepEqual(next, tallies.value)) tallies.value = next;
  }

  async function write<T>(
    request: {
      method: "POST" | "PUT" | "DELETE";
      body?: object;
      query?: object;
    },
    apply: (result: T, deck: string) => void,
  ) {
    const deck = openedDeck.value;

    if (!deck) return;

    const result = (await apiFetch(url(deck), request)) as T;

    if (openedDeck.value !== deck) return;

    applied = ++asked;
    wroteAt = Date.now();

    apply(result, deck);
  }

  function vote(node: Tree, options?: string[]) {
    own.value.voter ||= crypto.randomUUID();

    return write<VoteResult>(
      {
        method: "POST",
        body: { node: node.id, options, voter: own.value.voter },
      },
      ({ tally, mine }, deck) => {
        const poll = pollKey(node);

        tallies.value[poll] = tally;
        own.value.mine[ownKey(deck, poll)] = mine;
      },
    );
  }

  const reveal = (poll: string) =>
    write<Tally>({ method: "PUT", body: { poll } }, (tally) => {
      tallies.value[poll] = tally;
    });

  const reset = (poll: string) =>
    write<void>({ method: "DELETE", query: { poll } }, (_, deck) => {
      delete tallies.value[poll];
      delete own.value.mine[ownKey(deck, poll)];
    });

  const visibility = useDocumentVisibility();
  const followers = ref(0);
  const following = computed(
    () => followers.value > 0 && visibility.value === "visible",
  );

  const { pause, resume } = useIntervalFn(load, REFRESH_MS, {
    immediate: false,
  });

  watch(following, (on) => {
    if (!on) return pause();

    load();
    resume();
  });

  function follow() {
    followers.value++;

    return () => {
      followers.value--;
    };
  }

  return { tallies, mineFor, load, vote, reveal, reset, follow };
});
