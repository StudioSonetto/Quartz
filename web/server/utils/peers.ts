import { and, eq, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { components, nodes, slides } from "~~/server/db/schema";
import type { componentType } from "~~/server/db/schema";
import type { Tx } from "./slideRows";

// Postgres takes 65,534 values per query; a node row has 9.
export const ROWS_PER_INSERT = 5000;

// Returns how many it wrote.
export async function upsertNodes(tx: Tx, rows: (typeof nodes.$inferInsert)[]) {
  let count = 0;

  for (const batch of chunked(rows, ROWS_PER_INSERT)) {
    const written = await tx
      .insert(nodes)
      .values(batch)
      .onConflictDoUpdate({
        target: nodes.id,
        set: {
          name: sql`excluded.name`,
          path: sql`excluded.path`,
          reference: sql`excluded.reference`,
          unsynced: sql`excluded.unsynced`,
          locked: sql`excluded.locked`,
          type: sql`excluded.type`,
          sort_order: sql`excluded.sort_order`,
        },
        // Without this, an id from another user's deck overwrites their node.
        setWhere: sql`${nodes.slides} = excluded.slides`,
      })
      .returning({ id: nodes.id });

    count += written.length;
  }

  return count;
}

export interface ComponentRow {
  node: string;
  type: (typeof componentType.enumValues)[number];
  data: Record<string, any>;
}

export interface PeerLink {
  id: string;
  from: SyncTarget;
  to: SyncTarget;
}

export interface Peers {
  peersFor: (source: string, channel: SyncChannel) => string[];
  linksOf: (source: string) => PeerLink[];
}

export const NO_PEERS: Peers = { peersFor: () => [], linksOf: () => [] };

export function expandComponentsToPeers(
  rows: ComponentRow[],
  linksOf: (node: string) => PeerLink[],
  ownData: (
    node: string,
    type: ComponentRow["type"],
  ) => Record<string, any> | undefined = () => undefined,
): ComponentRow[] {
  const out = new Map<string, ComponentRow>();

  for (const row of rows) out.set(componentKey(row.node, row.type), row);

  const explicit = new Set(out.keys());

  for (const row of rows) {
    for (const link of linksOf(row.node)) {
      const key = componentKey(link.id, row.type);
      if (explicit.has(key)) continue;

      const data = linkedData(
        row.type,
        link.from,
        link.to,
        row.data,
        ownData(link.id, row.type),
      );

      if (data) out.set(key, { ...row, node: link.id, data });
    }
  }
  return [...out.values()];
}

export async function lookupPeers(tx: Tx, ids: string[]): Promise<Peers> {
  const links = new Map<string, PeerLink[]>();

  if (ids.length) {
    const src = alias(nodes, "src");
    const srcSlides = alias(slides, "src_slides");
    const peerSlides = alias(slides, "peer_slides");

    const peerRows = await tx
      .select({
        source: src.id,
        peer: nodes.id,
        path: src.path,
        unsynced: src.unsynced,
        peerPath: nodes.path,
        peerUnsynced: nodes.unsynced,
      })
      .from(src)
      .innerJoin(srcSlides, eq(src.slides, srcSlides.id))
      .innerJoin(
        peerSlides,
        and(
          eq(peerSlides.deck, srcSlides.deck),
          ne(peerSlides.id, srcSlides.id),
        ),
      )
      .innerJoin(
        nodes,
        and(
          eq(nodes.slides, peerSlides.id),
          eq(nodes.reference, src.reference),
          eq(nodes.type, src.type),
        ),
      )
      .where(
        and(
          inArray(src.id, ids),
          isNotNull(src.reference),
          ne(src.reference, ""),
          ne(nodes.id, src.id),
        ),
      );

    for (const row of peerRows) {
      const link = {
        id: row.peer,
        from: { path: row.path, unsynced: row.unsynced },
        to: { path: row.peerPath, unsynced: row.peerUnsynced },
      };

      links.set(row.source, [...(links.get(row.source) ?? []), link]);
    }
  }

  const linksOf = (source: string) => links.get(source) ?? [];

  return {
    linksOf,
    peersFor: (source, channel) =>
      linksOf(source)
        .filter((link) => syncs(link.from, channel) && syncs(link.to, channel))
        .map((link) => link.id),
  };
}

export async function writeWithPeers(
  tx: Tx,
  rows: ComponentRow[],
  peers: Pick<Peers, "linksOf">,
) {
  const partial = rows.flatMap((row) =>
    peers
      .linksOf(row.node)
      .filter((link) => !sharesWhole(row.type, link.from, link.to))
      .map((link) => ({ node: link.id, type: row.type })),
  );
  const own = new Map<string, Record<string, any>>();

  if (partial.length) {
    const stored = await tx
      .select({
        node: components.node,
        type: components.type,
        data: components.data,
      })
      .from(components)
      .where(
        or(
          ...partial.map((p) =>
            and(eq(components.node, p.node), eq(components.type, p.type)),
          ),
        ),
      )
      // Else a save landing between this read and the upsert loses its fields.
      .for("update");

    for (const row of stored)
      own.set(componentKey(row.node, row.type), row.data);
  }

  const componentRows = expandComponentsToPeers(
    rows,
    peers.linksOf,
    (node, type) => own.get(componentKey(node, type)),
  );

  for (const batch of chunked(componentRows, ROWS_PER_INSERT)) {
    await tx
      .insert(components)
      .values(batch)
      .onConflictDoUpdate({
        target: [components.node, components.type],
        set: { data: sql`excluded.data` },
      });
  }
}
