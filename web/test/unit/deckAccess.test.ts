import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeAll, expect, it, vi } from "vitest";
import { requireDeckReader } from "../../server/utils/deckAccess";
import save from "../../server/api/nodes/save.post";
import { inStoredSubtree, inSubtree } from "../../server/utils/inSubtree";
import { upsertNodes } from "../../server/utils/peers";
import { quartzError } from "../../server/utils/quartzError";
import { trackPaid } from "../../server/utils/requireModules";

const ME = "00000000-0000-4000-8000-000000000001";
const SLIDE = "00000000-0000-4000-8000-000000000002";
const THEIR_NODE = "00000000-0000-4000-8000-000000000003";

const fake = vi.hoisted(() => ({ db: null as any }));

vi.mock("~~/server/db", () => ({
  get db() {
    return fake.db;
  },
}));
vi.hoisted(() => vi.stubGlobal("defineEventHandler", (run: unknown) => run));

beforeAll(() => {
  vi.stubGlobal("requireUser", async () => ({ id: ME }));
  vi.stubGlobal("upsertNodes", upsertNodes);
  vi.stubGlobal("touchDeck", async () => {});
  vi.stubGlobal("trackPaid", trackPaid);
  vi.stubGlobal("lookupPeers", async () => ({ peersFor: () => [] }));
  vi.stubGlobal("writeWithPeers", async () => {});
  vi.stubGlobal("validateBody", async (event: any, schema: any) =>
    schema.parse(event.body),
  );
});

it("lets only the owner or a pass showing this deck read it", async () => {
  const read = (owner: string, pass?: object, showing?: string) => {
    vi.stubGlobal("readDiscordToken", () => pass ?? null);
    vi.stubGlobal("liveSession", async () => showing && { deck: showing });

    return requireDeckReader({} as any, async () => ({ deck: "d", owner }));
  };
  const refused = { statusCode: 404 };

  await expect(read(ME)).resolves.toMatchObject({ isOwner: true });
  await expect(read("them")).rejects.toMatchObject(refused);
  await expect(read("them", {}, "d")).resolves.toMatchObject({
    isOwner: false,
  });
  await expect(read("them", {}, "other")).rejects.toMatchObject(refused);
  await expect(read(ME, {})).rejects.toMatchObject(refused);
});

it("refuses a save that reuses a node id from someone else's slide", async () => {
  const guard = 'where "nodes"."slides" = excluded.slides';

  fake.db = drizzle(async (query) => {
    if (query.startsWith("select")) return { rows: [[SLIDE, "deck"]] };
    if (!query.startsWith('insert into "nodes"')) return { rows: [] };

    // Postgres skips the row only if the statement carries the guard.
    return { rows: query.includes(guard) ? [] : [[THEIR_NODE]] };
  });
  fake.db.transaction = (run: (tx: any) => unknown) => run(fake.db);

  const node = { id: THEIR_NODE, slides: SLIDE, name: "x", path: "root.x" };
  const body = { nodesToUpsert: [{ ...node, type: "core.text" }] };

  await expect(save({ body } as any)).rejects.toMatchObject({
    statusCode: 403,
  });
});

it("holds a free account's save to the deck's paid count", async () => {
  const type = "core.shape";

  registerTypeData({
    nodeTypes: [],
    componentTypes: [{ type, paid: true, defaultData: () => ({}) }],
  });
  vi.stubGlobal("quartzError", quartzError);
  vi.stubGlobal("lockedTypesIn", async () => [type]);

  const saveWith = async (body: object, before: number, after: number) => {
    const counts = [before, after];
    let kept: unknown;

    fake.db = drizzle(async (query, params) => {
      if (query.startsWith('update "decks"')) kept = params[0];
      if (!query.startsWith("select")) return { rows: [] };
      if (query.includes("count(")) {
        const ofComponents = query.includes('from "components"');

        return { rows: ofComponents ? [["deck", type, counts.shift()]] : [] };
      }

      return {
        rows: [query.includes("allowance") ? ["deck", {}] : [ME, "deck"]],
      };
    });
    fake.db.transaction = (run: (tx: any) => unknown) => run(fake.db);

    await save({ body } as any);

    return kept;
  };
  const target = { node: THEIR_NODE, type };

  await expect(
    saveWith({ componentsToUpsert: [{ ...target, data: {} }] }, 0, 1),
  ).rejects.toMatchObject({ statusCode: 403, data: { code: "module-locked" } });

  const kept = await saveWith({ componentsToDelete: [target] }, 1, 0);

  expect(JSON.parse(kept as string)).toEqual({ [type]: 1 });
});

it("deletes a node from where it is stored, not only where it was", async () => {
  let removal = "";

  fake.db = drizzle(async (query) => {
    if (query.startsWith("delete")) removal = query;

    const slides = query.startsWith("select") && !query.includes("count(");

    return { rows: slides ? [[SLIDE, "deck"]] : [] };
  });
  fake.db.transaction = (run: (tx: any) => unknown) => run(fake.db);
  vi.stubGlobal("lockedTypesIn", async () => []);
  vi.stubGlobal("inSubtree", inSubtree);
  vi.stubGlobal("inStoredSubtree", inStoredSubtree);

  const gone = { id: THEIR_NODE, slides: SLIDE, path: "root.moved" };

  await save({ body: { nodesToDelete: [gone] } } as any);

  expect(removal).toMatch(/select stored\.path/);
});
