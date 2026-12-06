export type RemoteRow = {
  table: "nodes" | "components";
  event: "INSERT" | "UPDATE" | "DELETE";
  row: Record<string, any>;
};

export function pickRemote(
  rows: RemoteRow[],
  known: (node: string) => string | undefined,
  busy: (key: string) => boolean,
): Map<string, RemoteRow[]> {
  const out = new Map<string, RemoteRow[]>();

  for (const remote of rows) {
    const { row } = remote;
    const isNode = remote.table === "nodes";

    const slide = isNode ? (row.slides ?? known(row.id)) : known(row.node);
    const key = isNode ? row.id : componentKey(row.node, row.type);

    if (!slide || busy(key)) continue;

    const list = out.get(slide);

    if (list) list.push(remote);
    else out.set(slide, [remote]);
  }

  return out;
}

export function ownWrites(ttl = 10_000, now = () => Date.now()) {
  const pending = new Map<string, number[]>();

  function live(key: string) {
    const list = pending.get(key)?.filter((until) => until >= now());

    if (list?.length) pending.set(key, list);
    else pending.delete(key);

    return list ?? [];
  }

  function sent(keys: Iterable<string>) {
    const until = now() + ttl;

    for (const key of pending.keys()) live(key);

    for (const key of keys) pending.set(key, [...live(key), until]);
  }

  function take(key: string) {
    const list = live(key);

    if (!list.length) return false;

    list.shift();

    if (list.length) pending.set(key, list);
    else pending.delete(key);

    return true;
  }

  return { sent, take };
}
