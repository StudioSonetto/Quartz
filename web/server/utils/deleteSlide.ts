import { and, count, eq, gt, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { db } from "~~/server/db";
import { decks, slides } from "~~/server/db/schema";

export async function deleteSlide(event: H3Event, deck: string, id: string) {
  await db.transaction(async (tx) => {
    await tx
      .select({ id: decks.id })
      .from(decks)
      .where(eq(decks.id, deck))
      .for("update");

    const [total] = await tx
      .select({ value: count() })
      .from(slides)
      .where(eq(slides.deck, deck));

    if ((total?.value ?? 0) <= 1)
      throw quartzError(
        409,
        "last-slide",
        "A deck must keep at least one slide.",
      );

    const [gone] = await tx
      .delete(slides)
      .where(and(eq(slides.id, id), eq(slides.deck, deck)))
      .returning({ index: slides.index });

    if (!gone) throw createError({ statusCode: 404 });

    await tx
      .update(slides)
      .set({ index: sql`${slides.index} - 1` })
      .where(and(eq(slides.deck, deck), gt(slides.index, gone.index)));
  });

  await removeSnapshots(event, [`${deck}/${id}.png`]);
}
