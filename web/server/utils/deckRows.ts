import { asc, eq, getColumns, type SQL } from "drizzle-orm";
import { db } from "~~/server/db";
import { components, nodes, slides } from "~~/server/db/schema";

export async function rowsWhere(
  which: SQL | undefined,
  tx: Pick<Tx, "select"> = db,
) {
  const [found, rows] = await Promise.all([
    tx
      .select(getColumns(nodes))
      .from(nodes)
      .innerJoin(slides, eq(nodes.slides, slides.id))
      .where(which)
      .orderBy(asc(nodes.path)),
    tx
      .select({
        node: components.node,
        type: components.type,
        data: components.data,
        slide: nodes.slides,
      })
      .from(components)
      .innerJoin(nodes, eq(components.node, nodes.id))
      .innerJoin(slides, eq(nodes.slides, slides.id))
      .where(which)
      .orderBy(asc(components.type)),
  ]);

  return { nodes: found, rows };
}

export async function deckRows(deck: string, tx: Pick<Tx, "select"> = db) {
  const which = eq(slides.deck, deck);
  const [found, rows] = await Promise.all([
    tx.select().from(slides).where(which).orderBy(asc(slides.index)),
    rowsWhere(which, tx),
  ]);

  return { slides: found, ...rows };
}
