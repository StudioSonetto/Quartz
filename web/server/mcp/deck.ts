import { and, eq } from "drizzle-orm";
import { db } from "~~/server/db";
import { decks } from "~~/server/db/schema";
import type { ComponentRow } from "~~/server/utils/peers";

export async function ownedDeck(userId: string, deck: string) {
  const [found] = await db
    .select({ id: decks.id, title: decks.title })
    .from(decks)
    .where(and(eq(decks.id, deck), eq(decks.lapidarist, userId)));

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

export async function loadForEdit(userId: string, deck: string) {
  const loaded = await loadDeck(userId, deck);
  const relocated: ComponentRow[] = [];
  const rows = normaliseComponents(loaded.nodes, loaded.rows, relocated);

  return { ...loaded, rows, relocated };
}
