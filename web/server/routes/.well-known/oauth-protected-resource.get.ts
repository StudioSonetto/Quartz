import { getSiteConfig } from "#site-config/server/composables";

export default defineEventHandler((event) => {
  const { url } = getSiteConfig(event);
  const { url: supabaseUrl } = useRuntimeConfig(event).public.supabase;

  return {
    resource: `${url}/api/mcp`,
    authorization_servers: [`${supabaseUrl}/auth/v1`],
  };
});
