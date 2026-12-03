import { and, asc, eq, isNotNull, ne, not, sql, type SQL } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import type { db } from "~~/server/db";
import { components, nodes, slides } from "~~/server/db/schema";

// Each type comes from the earliest peer sharing all of it, else the earliest
// sharing any; new nodes never adopt from each other.
export async function adoptFromPeers(
  tx: Pick<typeof db, "select" | "insert" | "update">,
  which: (table: Record<"id" | "slides", AnyPgColumn>) => SQL,
) {
  const peer = alias(nodes, "peer");
  const ownSlides = alias(slides, "own_slides");
  const peerSlides = alias(slides, "peer_slides");
  const own = alias(components, "own");

  const rows = await tx
    .select({
      node: nodes.id,
      type: components.type,
      data: components.data,
      ownData: own.data,
      path: nodes.path,
      unsynced: nodes.unsynced,
      peerPath: peer.path,
      peerUnsynced: peer.unsynced,
      name: peer.name,
      locked: peer.locked,
      index: peerSlides.index,
    })
    .from(nodes)
    .innerJoin(ownSlides, eq(ownSlides.id, nodes.slides))
    .innerJoin(
      peer,
      and(eq(peer.reference, nodes.reference), eq(peer.type, nodes.type)),
    )
    .innerJoin(peerSlides, eq(peerSlides.id, peer.slides))
    .innerJoin(components, eq(components.node, peer.id))
    .leftJoin(own, and(eq(own.node, nodes.id), eq(own.type, components.type)))
    .where(
      and(
        which(nodes),
        not(which(peer)),
        isNotNull(nodes.reference),
        ne(nodes.reference, ""),
        eq(peerSlides.deck, ownSlides.deck),
        ne(peerSlides.id, ownSlides.id),
      ),
    )
    .orderBy(nodes.id, components.type, asc(peerSlides.index));

  const earliest = new Map<string, (typeof rows)[number]>();

  for (const row of rows) {
    const seen = earliest.get(row.node);

    if (!seen || row.index < seen.index) earliest.set(row.node, row);
  }

  for (const row of earliest.values()) {
    const peer = { path: row.peerPath, unsynced: row.peerUnsynced };
    const both = (channel: SyncChannel) =>
      syncs(row, channel) && syncs(peer, channel);
    const set = {
      ...(both("name") && { name: row.name }),
      ...(both("locked") && { locked: row.locked }),
    };

    if (Object.keys(set).length)
      await tx.update(nodes).set(set).where(eq(nodes.id, row.node));
  }

  const adopted = new Map<string, ComponentRow & { whole: boolean }>();

  for (const row of rows) {
    const key = componentKey(row.node, row.type);
    const peer = { path: row.peerPath, unsynced: row.peerUnsynced };
    const whole = sharesWhole(row.type, peer, row);
    const seen = adopted.get(key);

    if (seen && (seen.whole || !whole)) continue;

    const data = linkedData(
      row.type,
      peer,
      row,
      row.data,
      row.ownData ?? undefined,
    );

    if (data) adopted.set(key, { node: row.node, type: row.type, data, whole });
  }

  if (!adopted.size) return;

  await tx
    .insert(components)
    .values([...adopted.values()].map(({ whole: _, ...row }) => row))
    .onConflictDoUpdate({
      target: [components.node, components.type],
      set: { data: sql`excluded.data` },
    });
}
