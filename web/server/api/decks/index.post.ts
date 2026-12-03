export default defineEventHandler(async (event) => {
  const user = await requireUser(event);

  await requireDeckRoom(user.id);

  return createBlankDeck(user.id);
});
