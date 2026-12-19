import type { Provider, User } from "@supabase/supabase-js";

export const useAuthStore = defineStore("auth", () => {
  const client = useSupabaseClient();
  const route = useRoute();
  const redirect = useSupabaseCookieRedirect();

  const user = ref<User | null>(useSupabaseUser().value);
  const isSignedIn = computed(() => !!user.value);

  client.auth.onAuthStateChange((event, session) => {
    user.value = session?.user || null;

    if (event === "SIGNED_IN" && route.path.startsWith("/auth")) {
      const path = redirect.pluck() || "/atelier";

      navigateTo(path, { replace: true, external: path.startsWith("/api/") });
    } else if (event === "SIGNED_OUT") {
      navigateTo("/auth", { replace: true });
    }
  });

  async function register(
    email: string,
    password: string,
    options: { username: string; captchaToken: string },
  ) {
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: {
          username: options.username,
        },
        captchaToken: options.captchaToken,
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });

    if (error) throw error;

    return data;
  }

  async function signIn(email: string, password: string, captchaToken: string) {
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
      options: { captchaToken },
    });

    if (error) throw error;

    return data;
  }

  async function signInWithProvider(provider: Provider) {
    const { error } = await client.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });

    if (error) throw error;
  }

  async function signOut() {
    await client.auth.signOut();

    user.value = null;

    clearNuxtState("deck-list");
    useDeckStore().clearDeck(null);
  }

  return { user, isSignedIn, register, signIn, signInWithProvider, signOut };
});
