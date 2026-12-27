import { and, eq, inArray, or } from "drizzle-orm";
import { components, nodes } from "~~/server/db/schema";
import type { ComponentRow } from "~~/server/utils/peers";

type States = Map<string, SlideState>;

export function slideStates(loaded: {
  slides: { id: string }[];
  nodes: NodeModel[];
  rows: ComponentRow[];
}): States {
  const slideOf = new Map(loaded.nodes.map((n) => [n.id, n.slides]));
  const bySlide = Map.groupBy(loaded.nodes, (n) => n.slides);
  const rows = Map.groupBy(loaded.rows, (r) => slideOf.get(r.node));

  return new Map(
    loaded.slides.map(({ id }) => [
      id,
      {
        nodes: bySlide.get(id) ?? [],
        components: (rows.get(id) ?? []).map(
          ({ node, type, data }) => ({ node, type, data }) as ComponentModel,
        ),
      },
    ]),
  );
}

// What every slide holds once `slide` is as given.
export function withLinked(
  states: States,
  slide: string,
  after: SlideState,
): States {
  const others = [...states].flatMap(([id, state]) =>
    id === slide ? [] : [{ id, state }],
  );
  const { now, changed } = spreadInside(
    states.get(slide)!.nodes,
    after,
    others,
  );
  const next = new Map(states).set(slide, now);

  for (const { id, state } of changed) next.set(id, state);

  return next;
}

export const without = (states: States, gone: NodeModel[]): States =>
  [...Map.groupBy(gone, (n) => n.slides)].reduce(
    (now, [slide, removed]) =>
      withLinked(now, slide, withoutSubtrees(now.get(slide)!, removed)),
    states,
  );

export function planWrite(before: States, after: States) {
  const upsert: NodeModel[] = [];
  const rows: ComponentRow[] = [];
  const remove: string[] = [];
  const drop: Pick<ComponentRow, "node" | "type">[] = [];

  for (const [id, now] of after) {
    const was = before.get(id)!;

    if (now === was) continue;

    const ops = diffSlideState(was, now);
    const changed = new Set(ops.nodes);
    const written = new Set(
      ops.components.map((c) => componentKey(c.node, c.type)),
    );
    const removed = new Set(ops.deletes.map((n) => n.id));

    upsert.push(...now.nodes.filter((n) => changed.has(n.id)));
    rows.push(
      ...(now.components.filter((c) =>
        written.has(componentKey(c.node, c.type)),
      ) as ComponentRow[]),
    );
    remove.push(...removed);
    drop.push(...ops.componentDeletes.filter((c) => !removed.has(c.node)));
  }

  return { upsert, rows, remove, drop };
}

export async function writeStates(
  tx: Tx,
  { upsert, rows, remove, drop }: ReturnType<typeof planWrite>,
) {
  if (remove.length) await tx.delete(nodes).where(inArray(nodes.id, remove));

  if (drop.length)
    await tx
      .delete(components)
      .where(
        or(
          ...drop.map((c) =>
            and(eq(components.node, c.node), eq(components.type, c.type)),
          ),
        ),
      );

  await upsertNodes(tx, upsert);
  await writeWithPeers(tx, rows, NO_PEERS);
}
