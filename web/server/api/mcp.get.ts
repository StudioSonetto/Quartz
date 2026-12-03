// A stateless server has no stream to offer; an open GET would hang.
export default defineEventHandler(() => {
  throw createError({ statusCode: 405, statusMessage: "Method Not Allowed" });
});
