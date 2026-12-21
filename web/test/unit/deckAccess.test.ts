import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeAll, expect, it, vi } from "vitest";
import { requireDeckReader } from "../../server/utils/deckAccess";
import save from "../../server/api/nodes/save.post";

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
});

it("lets only the owner or a pass showing this deck read it", async () => {
  const read = (owner: string, pass?: object, showing?: string) => {
    vi.stubGlobal("readDiscordToken", () => pass ?? null);
    vi.stubGlobal("liveSession", async () => showing && { deck: showing });

    return requireDeckReader({} as any, async () => ({ deck: "d", owner }));
  };
  const refused = { statusCode: 404 };

  await expect(read(ME)).resolves.toMatchObject({ deck: "d" });
  await expect(read("them")).rejects.toMatchObject(refused);
  await expect(read("them", {}, "d")).resolves.toMatchObject({ deck: "d" });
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

  vi.stubGlobal("ROWS_PER_INSERT", 5000);
  vi.stubGlobal("touchDeck", async () => {});
  vi.stubGlobal("lockedModulesIn", async () => []);
  vi.stubGlobal("lookupPeers", async () => ({ peersFor: () => [] }));
  vi.stubGlobal("writeWithPeers", async () => {});
  vi.stubGlobal("validateBody", async (event: any, schema: any) =>
    schema.parse(event.body),
  );

  const node = { id: THEIR_NODE, slides: SLIDE, name: "x", path: "root.x" };
  const body = { nodesToUpsert: [{ ...node, type: "core.text" }] };

  await expect(save({ body } as any)).rejects.toMatchObject({
    statusCode: 403,
  });
});
