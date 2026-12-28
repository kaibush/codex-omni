function httpUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (url.username || url.password || url.search || url.hash) return "";
    return url.toString().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

export function resolveStudioIntegration(environment: Record<string, unknown>) {
  const studioUrl = httpUrl(environment.VITE_STUDIO_URL);
  const registryUrl = httpUrl(environment.VITE_PLUGIN_REGISTRY_URL) || studioUrl;
  return { studioUrl, registryUrl };
}

export function studioIntegration() {
  return resolveStudioIntegration(import.meta.env);
}
