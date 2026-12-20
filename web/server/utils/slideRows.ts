import { eq } from "drizzle-orm";
import { db } from "~~/server/db";
import { decks, nodes, slides } from "~~/server/db/schema";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const lockDeck = (tx: Tx, deck: string) =>
  tx
    .select({ id: decks.id })
    .from(decks)
    .where(eq(decks.id, deck))
    .for("update");

export async function insertBlankSlide(
  tx: Tx,
  deck: string,
  index: number,
  {
    id = crypto.randomUUID(),
    root = crypto.randomUUID(),
  }: { id?: string; root?: string } = {},
) {
  const [slide] = await tx
    .insert(slides)
    .values({ id, deck, index })
    .onConflictDoNothing({ target: slides.id })
    .returning();

  if (!slide) return;

  await tx.insert(nodes).values({
    id: root,
    slides: id,
    name: `Slides ${index + 1}`,
    path: ROOT_PATH,
    type: "core.group",
    reference: "root",
  });

  return { ...slide, root };
}

export const createBlankDeck = (owner: string, title?: string) =>
  db.transaction(async (tx) => {
    const [deck] = await tx
      .insert(decks)
      .values({ lapidarist: owner, ...(title && { title }) })
      .returning();

    await insertBlankSlide(tx, deck!.id, 0);

    return deck!;
  });
