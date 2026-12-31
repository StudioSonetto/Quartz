import { drizzle } from "drizzle-orm/pg-proxy";
import { expect, it, vi } from "vitest";
import post from "../../server/api/decks/[id]/votes.post";
import { deckOwnerColumns } from "../../server/utils/deckAccess";
import { pollNodes, requireVotesReader } from "../../server/utils/votes";

const DECK = "00000000-0000-4000-8000-000000000001";
const POLL = "00000000-0000-4000-8000-000000000002";
const VOTER = "00000000-0000-4000-8000-000000000003";

const fake = vi.hoisted(() => ({ db: null as any }));

vi.mock("~~/server/db", () => ({
  get db() {
    return fake.db;
  },
}));
vi.hoisted(() => vi.stubGlobal("defineEventHandler", (run: unknown) => run));

it("takes votes only for a real option of a poll in a public deck", async () => {
  const options = [{ id: "a", text: "A" }];
  let saved = 0;

  vi.stubGlobal("deckOwnerColumns", deckOwnerColumns);
  vi.stubGlobal("requireVotesReader", requireVotesReader);
  vi.stubGlobal("pollNodes", pollNodes);
  vi.stubGlobal("readDiscordToken", () => null);
  vi.stubGlobal("requireUser", async () => ({ id: "owner" }));
  vi.stubGlobal("getRouterParam", () => DECK);
  vi.stubGlobal("votedAt", 0);
  vi.stubGlobal("deckTallies", async () => ({}));
  vi.stubGlobal("validateBody", async (event: any, schema: any) =>
    schema.parse(event.body),
  );

  const vote = (isPublic: boolean, pollDeck: string, option: string) => {
    fake.db = drizzle(async (query, params) => {
      if (query.startsWith("insert")) saved++;
      if (query.includes('from "decks"'))
        return { rows: [[DECK, "owner", isPublic]] };
      if (!query.includes('from "nodes"')) return { rows: [] };

      const guarded =
        query.includes('"slides"."deck" = ') && !params.includes(pollDeck);

      return {
        rows: guarded ? [] : [[POLL, "root.p", null, null, { options }]],
      };
    });

    const body = { node: POLL, options: [option], voter: VOTER };

    return post({ body } as any);
  };

  const refused = { statusCode: 404 };

  await expect(vote(false, DECK, "a")).rejects.toMatchObject(refused);
  await expect(vote(true, "other", "a")).rejects.toMatchObject(refused);
  await expect(vote(true, DECK, "x")).rejects.toMatchObject(refused);
  expect(saved).toBe(0);

  await expect(vote(true, DECK, "a")).rejects.toMatchObject({
    statusCode: 409,
  });
  expect(saved).toBe(1);
});
