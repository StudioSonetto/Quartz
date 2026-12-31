export default defineEventHandler(async (event) => {
  const deck = getRouterParam(event, "id")!;
  const { isPublic } = await requireVotesReader(event, deck);

  setHeader(
    event,
    "Cache-Control",
    isPublic ? "public, max-age=0, s-maxage=2" : "private, no-store",
  );

  return deckTallies(deck);
});
