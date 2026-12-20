import { asc, eq, getColumns } from "drizzle-orm";
import { db } from "~~/server/db";
import { components, nodes, slides } from "~~/server/db/schema";

export async function deckRows(deck: string, tx: Pick<Tx, "select"> = db) {
  const [deckSlides, deckNodes, rows] = await Promise.all([
    tx
      .select()
      .from(slides)
      .where(eq(slides.deck, deck))
      .orderBy(asc(slides.index)),
    tx
      .select(getColumns(nodes))
      .from(nodes)
      .innerJoin(slides, eq(nodes.slides, slides.id))
      .where(eq(slides.deck, deck))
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
      .where(eq(slides.deck, deck))
      .orderBy(asc(components.type)),
  ]);

  return { slides: deckSlides, nodes: deckNodes, rows };
}
