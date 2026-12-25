import { serverSupabaseServiceRole } from "#supabase/server";
import { and, eq } from "drizzle-orm";
import type { H3Event } from "h3";
import { db } from "~~/server/db";
import { components, decks, nodes, slides } from "~~/server/db/schema";

export async function copyDeck(
  event: H3Event,
  source: typeof decks.$inferSelect,
  owner: string,
  fields: Partial<typeof decks.$inferInsert> = {},
) {
  const storage = serverSupabaseServiceRole(event).storage;
  const assetNames = listFolder(storage.from("assets"), source.id).catch(
    () => null,
  );

  const {
    slides: sourceSlides,
    nodes: sourceNodes,
    rows,
  } = await deckRows(source.id);
  const sourceComponents = rows.map(({ slide: _, ...row }) => row);
  const files = usedAssets((await assetNames) ?? [], sourceComponents);

  if (files.length && !source.is_template) {
    const paths = files.map((name) => `${source.id}/${name}`);

    if (!(await assetsRoom(owner, await storedBytes(paths))))
      throw quartzError(403, "storage-full", "Storage full");
  }

  const slideIds = new Map(
    sourceSlides.map((s) => [s.id, crypto.randomUUID()]),
  );
  const nodeIds = new Map(sourceNodes.map((n) => [n.id, crypto.randomUUID()]));
  const labels = new Map(
    sourceNodes.map((n) => [nodeLabel(n.id), nodeLabel(nodeIds.get(n.id)!)]),
  );

  const deck = await db.transaction(async (tx) => {
    const deck = await tx
      .insert(decks)
      .values({
        lapidarist: owner,
        title: source.title,
        template: source.id,
        module_allowance: paidCounts(
          sourceNodes.map((n) => n.type),
          sourceComponents.map((c) => c.type),
        ),
        ...fields,
      })
      .returning()
      .then(([d]) => d!);

    if (sourceSlides.length)
      await tx.insert(slides).values(
        sourceSlides.map((s) => ({
          id: slideIds.get(s.id)!,
          deck: deck.id,
          index: s.index,
        })),
      );

    for (const batch of chunked(sourceNodes, ROWS_PER_INSERT))
      await tx.insert(nodes).values(
        batch.map((n) => ({
          ...n,
          id: nodeIds.get(n.id)!,
          slides: slideIds.get(n.slides)!,
          path: remapPath(n.path, labels),
        })),
      );

    for (const batch of chunked(sourceComponents, ROWS_PER_INSERT))
      await tx
        .insert(components)
        .values(batch.map((c) => ({ ...c, node: nodeIds.get(c.node)! })));

    return deck;
  });

  const copy = (bucket: "assets" | "snapshots", from: string, to: string) =>
    storage
      .from(bucket)
      .copy(from, to)
      .then(({ error }) => {
        if (error) console.error("template file copy failed", from, error);
      });

  await Promise.all([
    ...files.map((name) =>
      copy("assets", `${source.id}/${name}`, `${deck.id}/${name}`),
    ),
    ...sourceSlides.map((s) =>
      copy(
        "snapshots",
        `${source.id}/${s.id}.png`,
        `${deck.id}/${slideIds.get(s.id)}.png`,
      ),
    ),
  ]);

  return deck;
}

export const findTemplate = (id: string) =>
  db
    .select()
    .from(decks)
    .where(and(eq(decks.id, id), eq(decks.is_template, true)))
    .then(([row]) => row);
