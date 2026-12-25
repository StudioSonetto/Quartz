import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "~~/server/db";
import {
  components,
  componentType,
  decks,
  nodes,
  nodeType,
  slides,
} from "~~/server/db/schema";

const channels = new Set<string>([
  "name",
  "locked",
  ...componentType.enumValues,
]);

// Field channels are `<type>.<field>`, e.g. core.layout.background.
const isSyncChannel = (value: string) =>
  channels.has(value) ||
  componentType.enumValues.some(
    (type) =>
      value.startsWith(`${type}.`) &&
      /^[A-Za-z]\w*$/.test(value.slice(type.length + 1)),
  );

const bodySchema = z.object({
  nodesToUpsert: z
    .array(
      z.object({
        id: z.string().uuid(),
        slides: z.string().uuid(),
        name: z.string(),
        path: z.string(),
        reference: z.string().nullable().optional(),
        unsynced: z
          .array(z.string().refine(isSyncChannel, "unknown sync channel"))
          .nullable()
          .optional(),
        locked: z.boolean().default(false),
        type: z.enum(nodeType.enumValues),
        sort_order: z.number().int().default(0),
      }),
    )
    .default([]),
  nodesToDelete: z
    .array(z.object({ path: z.string(), slides: z.string().uuid() }))
    .default([]),
  componentsToUpsert: z
    .array(
      z.object({
        node: z.string().uuid(),
        type: z.enum(componentType.enumValues),
        data: z.record(z.string(), z.any()).default({}),
      }),
    )
    .default([]),
  componentsToDelete: z
    .array(
      z.object({
        node: z.string().uuid(),
        type: z.enum(componentType.enumValues),
      }),
    )
    .default([]),
});

export default defineEventHandler(async (event) => {
  const user = await requireUser(event);

  const {
    nodesToUpsert,
    nodesToDelete,
    componentsToUpsert,
    componentsToDelete,
  } = await validateBody(event, bodySchema);

  const slideIds = [
    ...new Set([
      ...nodesToUpsert.map((node) => node.slides),
      ...nodesToDelete.map((node) => node.slides),
    ]),
  ];

  const upsertIds = new Set(nodesToUpsert.map((node) => node.id));
  const componentNodeIds = [
    ...new Set(
      [...componentsToUpsert, ...componentsToDelete].map(
        (component) => component.node,
      ),
    ),
  ];
  const foreignNodeIds = componentNodeIds.filter((id) => !upsertIds.has(id));

  const changesPaid =
    nodesToDelete.length > 0 ||
    componentsToDelete.some((component) => isPaid(component.type)) ||
    nodesToUpsert.some((node) => isPaid(node.type)) ||
    componentsToUpsert.some((component) => isPaid(component.type));
  const mayChangePaid =
    changesPaid || nodesToUpsert.some((node) => node.reference);

  const [ownedSlides, ownedNodes, lockedTypes] = await Promise.all([
    slideIds.length
      ? db
          .select({ id: slides.id, deck: slides.deck })
          .from(slides)
          .innerJoin(decks, eq(slides.deck, decks.id))
          .where(
            and(inArray(slides.id, slideIds), eq(decks.lapidarist, user.id)),
          )
      : [],
    foreignNodeIds.length
      ? db
          .select({ id: nodes.id, deck: slides.deck })
          .from(nodes)
          .innerJoin(slides, eq(nodes.slides, slides.id))
          .innerJoin(decks, eq(slides.deck, decks.id))
          .where(
            and(
              inArray(nodes.id, foreignNodeIds),
              eq(decks.lapidarist, user.id),
            ),
          )
      : [],
    mayChangePaid ? lockedTypesIn(user.id, paidTypes()) : [],
  ]);

  if (
    ownedSlides.length !== slideIds.length ||
    ownedNodes.length !== foreignNodeIds.length
  )
    throw createError({ statusCode: 403 });

  const deckIds = [
    ...new Set([...ownedSlides, ...ownedNodes].map((row) => row.deck)),
  ];

  await db.transaction(async (tx) => {
    await touchDeck(tx, ...deckIds);

    const keyedUpserts = nodesToUpsert.filter((node) => !!node.reference);
    const storedNodes = new Map<string, { name: string; locked: boolean }>();

    if (keyedUpserts.length) {
      const stored = await tx
        .select({ id: nodes.id, name: nodes.name, locked: nodes.locked })
        .from(nodes)
        .where(
          inArray(
            nodes.id,
            keyedUpserts.map((node) => node.id),
          ),
        );

      for (const node of stored) storedNodes.set(node.id, node);
    }

    // A new linked node may hold stale data, so it adopts instead of pushing.
    const created = new Set(
      keyedUpserts.map((node) => node.id).filter((id) => !storedNodes.has(id)),
    );

    const settlePaid = await trackPaid(
      tx,
      deckIds,
      changesPaid || created.size ? lockedTypes : [],
    );

    const renamed = keyedUpserts.filter(
      (node) => storedNodes.get(node.id)?.name !== node.name,
    );

    const relocked = keyedUpserts.filter((node) => {
      const stored = storedNodes.get(node.id);

      return stored && stored.locked !== node.locked;
    });

    for (const batch of chunked(nodesToUpsert, ROWS_PER_INSERT)) {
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

      if (written.length !== batch.length)
        throw createError({ statusCode: 403 });
    }

    for (const node of nodesToDelete) {
      await tx
        .delete(nodes)
        .where(
          and(
            inSubtree(node.slides, node.path),
            notInArray(nodes.id, [...upsertIds]),
          ),
        );
    }

    const peerLookupIds = [
      ...new Set([
        ...componentNodeIds,
        ...renamed.map((node) => node.id),
        ...relocked.map((node) => node.id),
      ]),
    ].filter((id) => !created.has(id));
    const peers = await lookupPeers(tx, peerLookupIds);
    const { peersFor } = peers;

    const pushToPeers = async (
      field: "name" | "locked",
      changed: typeof nodesToUpsert,
    ) => {
      for (const [value, group] of Map.groupBy(changed, (n) => n[field])) {
        const targets = group.flatMap((node) => peersFor(node.id, field));

        if (targets.length)
          await tx
            .update(nodes)
            .set({ [field]: value })
            .where(inArray(nodes.id, [...new Set(targets)]));
      }
    };

    await pushToPeers("name", renamed);
    await pushToPeers("locked", relocked);

    await writeWithPeers(tx, componentsToUpsert, peers);

    if (created.size)
      await adoptFromPeers(tx, (t) => inArray(t.id, [...created]));

    for (const [type, group] of Map.groupBy(
      componentsToDelete,
      (target) => target.type,
    )) {
      const ids = new Set(
        group.flatMap(({ node }) => [node, ...peersFor(node, type)]),
      );

      await tx
        .delete(components)
        .where(
          and(inArray(components.node, [...ids]), eq(components.type, type)),
        );
    }

    await settlePaid();
  });
});
