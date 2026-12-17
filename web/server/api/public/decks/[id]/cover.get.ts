import { serverSupabaseServiceRole } from "#supabase/server";
import { and, eq } from "drizzle-orm";
import { db } from "~~/server/db";
import { decks, slides } from "~~/server/db/schema";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;

  const [deck] = await db
    .select({ slide: slides.id })
    .from(decks)
    .leftJoin(slides, and(eq(slides.deck, decks.id), eq(slides.index, 0)))
    .where(and(eq(decks.id, id), eq(decks.is_public, true)));

  if (!deck) throw createError({ statusCode: 404 });

  const { data } = deck.slide
    ? await serverSupabaseServiceRole(event)
        .storage.from("snapshots")
        .createSignedUrl(`${id}/${deck.slide}.png`, 60 * 60)
    : { data: null };

  return sendRedirect(event, data?.signedUrl ?? "/images/og-image.png");
});
