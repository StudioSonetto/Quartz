export default defineNuxtPlugin(() => {
  const pass = useDiscordPass();
  const fetch = globalThis.fetch;

  globalThis.fetch = (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      location.href,
    );

    if (
      !pass.value ||
      url.origin !== location.origin ||
      !url.pathname.startsWith("/api/")
    )
      return fetch(input, init);

    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );

    headers.set("Authorization", `Bearer ${pass.value}`);

    return fetch(input, { ...init, headers });
  };
});
