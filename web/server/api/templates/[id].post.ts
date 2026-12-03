export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const id = getRouterParam(event, "id")!;

  const [template] = await Promise.all([
    findTemplate(id),
    requireDeckRoom(user.id),
  ]);

  if (!template) throw createError({ statusCode: 404 });

  return copyDeck(event, template, user.id);
});
