import { and, eq } from "drizzle-orm";
import { db } from "~~/server/db";
import { decks } from "~~/server/db/schema";
import type { ComponentRow } from "~~/server/utils/peers";

const owned = (tx: Pick<Tx, "select">, userId: string, deck: string) =>
  tx
    .select({ id: decks.id, title: decks.title })
    .from(decks)
    .where(and(eq(decks.id, deck), eq(decks.lapidarist, userId)));

export async function ownedDeck(userId: string, deck: string) {
  const [found] = await owned(db, userId, deck);

  if (!found) throw quartzError(404, "no-deck");

  return found;
}

export async function loadDeck(userId: string, deck: string) {
  const [found, rows] = await Promise.all([
    ownedDeck(userId, deck),
    deckRows(deck),
  ]);

  return { deck: found, ...rows };
}

// Holds the deck until the transaction ends, so edits run one at a time.
export async function lockAndLoad(tx: Tx, userId: string, deck: string) {
  const [found] = await owned(tx, userId, deck).for("update");

  if (!found) throw quartzError(404, "no-deck");

  return { deck: found, ...(await deckRows(deck, tx)) };
}

export async function loadForEdit(tx: Tx, userId: string, deck: string) {
  const loaded = await lockAndLoad(tx, userId, deck);
  const relocated: ComponentRow[] = [];
  const rows = normaliseComponents(loaded.nodes, loaded.rows, relocated);

  return { ...loaded, rows, relocated };
}
