import { or } from "drizzle-orm";
import { nodes } from "~~/server/db/schema";
import type { Peers } from "~~/server/utils/peers";

// A linked copy receives the same field, so its derived children go stale too.
export function withPeers(
  ids: string[],
  byId: Map<string, NodeModel>,
  peers: Peers,
) {
  const all = new Set(ids);

  for (const id of ids) {
    const derived = nodeData(byId.get(id)!.type)?.childrenFrom;

    if (!derived) continue;

    const own = fieldChannelsOf(derived.component).includes(derived.field);
    const channel: SyncChannel = own
      ? `${derived.component}.${derived.field}`
      : derived.component;

    for (const peer of peers.peersFor(id, channel)) all.add(peer);
  }

  return [...all];
}

export async function clearChildren(tx: Tx, parents: NodeModel[]) {
  if (!parents.length) return;

  await tx
    .delete(nodes)
    .where(or(...parents.map((node) => belowNode(node.slides, node.path))));
}
