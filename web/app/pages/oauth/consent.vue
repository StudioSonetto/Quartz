<template>
  <Title>Authorise | Quartz</Title>
  <div class="oauth-consent">
    <section class="oauth-consent-card">
      <p v-if="state === 'loading'" class="oauth-consent-body">Loading…</p>
      <template v-else-if="state === 'error'">
        <h2 class="oauth-consent-title">Something went wrong</h2>
        <p class="oauth-consent-body">{{ error }}</p>
      </template>
      <template v-else-if="details">
        <h2 class="oauth-consent-title">
          {{ details.client.name }} wants access
        </h2>
        <p class="oauth-consent-body">
          It can read and change your Quartz account's data.
        </p>
        <p class="oauth-consent-meta">
          Returns to {{ returnHost }} · Signed in as {{ details.user.email }}
        </p>
        <p v-if="error" class="oauth-consent-error">{{ error }}</p>
        <div class="oauth-consent-actions">
          <UIButton :disabled="busy" @click="decide('deny')">Deny</UIButton>
          <UIButton variant="solid" :disabled="busy" @click="decide('approve')">
            Approve
          </UIButton>
        </div>
      </template>
    </section>
  </div>
</template>

<style scoped lang="postcss">
.oauth-consent {
  @apply flex justify-center items-center min-h-screen px-4;

  .oauth-consent-card {
    @apply w-full max-w-md flex flex-col gap-6 text-center;
  }

  .oauth-consent-title {
    @apply ui-text-6;
  }

  .oauth-consent-body {
    @apply ui-text-5;
  }

  .oauth-consent-meta {
    @apply ui-muted;
  }

  .oauth-consent-error {
    @apply text-red-500;
  }

  .oauth-consent-actions {
    @apply flex gap-3;

    > * {
      @apply flex-1;
    }
  }
}
</style>

<script setup lang="ts">
import type { OAuthAuthorizationDetails } from "@supabase/supabase-js";

const client = useSupabaseClient();
const route = useRoute();

const state = ref<"loading" | "ready" | "error">("loading");
const details = ref<OAuthAuthorizationDetails | null>(null);
const error = ref("");
const busy = ref(false);

const authorisationId = computed(() => {
  const id = route.query.authorization_id;

  return typeof id === "string" ? id : "";
});

const returnHost = computed(() => {
  try {
    return new URL(details.value?.redirect_uri ?? "").host;
  } catch {
    return details.value?.redirect_uri ?? "";
  }
});

function fail(message: string) {
  error.value = message;
  state.value = "error";
}

onMounted(async () => {
  if (!authorisationId.value) {
    return fail("This authorisation link is missing its request ID.");
  }

  const { data, error: err } = await client.auth.oauth.getAuthorizationDetails(
    authorisationId.value,
  );

  if (err || !data) {
    return fail(err?.message || "This authorisation request was not found.");
  }

  if ("redirect_url" in data) {
    window.location.href = data.redirect_url;

    return;
  }

  details.value = data;
  state.value = "ready";
});

async function decide(choice: "approve" | "deny") {
  busy.value = true;
  error.value = "";

  const options = { skipBrowserRedirect: true };
  const { data, error: err } =
    choice === "approve"
      ? await client.auth.oauth.approveAuthorization(
          authorisationId.value,
          options,
        )
      : await client.auth.oauth.denyAuthorization(
          authorisationId.value,
          options,
        );

  if (err || !data) {
    busy.value = false;
    error.value = err?.message || "Could not record your choice. Try again.";

    return;
  }

  window.location.href = data.redirect_url;
}
</script>
