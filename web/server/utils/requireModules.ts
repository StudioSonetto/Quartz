import { and, count, eq, inArray } from "drizzle-orm";
import { db } from "~~/server/db";
import {
  components,
  decks,
  lapidaries,
  nodes,
  slides,
} from "~~/server/db/schema";

export async function unlockedModulesOf(
  userId: string,
  tx: Pick<Tx, "select"> = db,
) {
  const [row] = await tx
    .select({ unlocked: lapidaries.unlocked_modules })
    .from(lapidaries)
    .where(eq(lapidaries.id, userId));

  return row?.unlocked ?? [];
}

export async function lockedTypesIn(
  userId: string,
  types: string[],
  tx?: Pick<Tx, "select">,
) {
  const paid = types.filter(isPaid);

  if (!useRuntimeConfig().polarAccessToken || !paid.length) return [];

  const unlocked = await unlockedModulesOf(userId, tx);

  return paid.filter((type) => !unlocked.includes(moduleOf(type)));
}

async function paidCountsIn(tx: Tx, deckIds: string[]) {
  const counts = new Map<string, Record<string, number>>(
    deckIds.map((id) => [id, {}]),
  );

  const nodeRows = await tx
    .select({ deck: slides.deck, type: nodes.type, n: count() })
    .from(nodes)
    .innerJoin(slides, eq(nodes.slides, slides.id))
    .where(
      and(inArray(slides.deck, deckIds), inArray(nodes.type, paidNodeTypes())),
    )
    .groupBy(slides.deck, nodes.type);

  const componentRows = await tx
    .select({ deck: slides.deck, type: components.type, n: count() })
    .from(components)
    .innerJoin(nodes, eq(components.node, nodes.id))
    .innerJoin(slides, eq(nodes.slides, slides.id))
    .where(
      and(
        inArray(slides.deck, deckIds),
        inArray(components.type, paidComponentTypes()),
      ),
    )
    .groupBy(slides.deck, components.type);

  for (const { deck, type, n } of [...nodeRows, ...componentRows])
    counts.get(deck)![type] = n;

  return counts;
}

// Call before the writes, and what it returns after them.
export async function trackPaid(tx: Tx, deckIds: string[], locked: string[]) {
  if (!locked.length) return async () => {};

  const before = await paidCountsIn(tx, deckIds);

  return async () => {
    const after = await paidCountsIn(tx, deckIds);
    const changed = deckIds.filter(
      (id) => !deepEqual(before.get(id), after.get(id)),
    );

    if (!changed.length) return;

    const allowances = await tx
      .select({ id: decks.id, allowance: decks.module_allowance })
      .from(decks)
      .where(inArray(decks.id, changed));

    for (const { id, allowance } of allowances) {
      const counts = [before.get(id)!, after.get(id)!] as const;

      if (overAllowance(...counts, allowance))
        throw quartzError(403, "module-locked", "Module locked");

      const kept = keptAllowance(...counts, allowance);

      if (kept)
        await tx
          .update(decks)
          .set({ module_allowance: kept })
          .where(eq(decks.id, id));
    }
  };
}
