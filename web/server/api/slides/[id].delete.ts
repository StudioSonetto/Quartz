export default defineEventHandler(async (event) => {
  const user = await requireUser(event);

  const id = getRouterParam(event, "id")!;

  const { deck } = await requireSlideOwner(id, user.id);

  await deleteSlide(event, deck, id, user.id);

  setResponseStatus(event, 204);
});
