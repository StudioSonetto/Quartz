import { and, eq } from "drizzle-orm";
import { db } from "~~/server/db";
import { decks } from "~~/server/db/schema";

export async function ownedDeck(userId: string, deck: string) {
  const [found] = await db
    .select({
      id: decks.id,
      title: decks.title,
      is_template: decks.is_template,
    })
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
