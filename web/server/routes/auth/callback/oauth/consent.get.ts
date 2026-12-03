export default defineEventHandler((event) => {
  const query = new URLSearchParams(getQuery(event) as Record<string, string>);

  return sendRedirect(event, `/oauth/consent?${query}`, 302);
});
