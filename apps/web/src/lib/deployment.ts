function normalizeBasePath(value: string): string {
  const path = value.trim().replace(/\/+$/, "");
  if (!path) return "";
  if (!path.startsWith("/") || path.startsWith("//") || /[\\?#]/.test(path)) return "";
  if (
    path
      .slice(1)
      .split("/")
      .some((segment) => !segment || segment === "." || segment === "..")
  )
    return "";
  return path;
}

export function appBasePath(): string {
  if (typeof document === "undefined") return "";
  const configured = document.querySelector<HTMLMetaElement>('meta[name="codex-omni-base-path"]');
  if (configured) return normalizeBasePath(configured.content);
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  if (!entry || typeof window === "undefined") return "";
  try {
    const url = new URL(entry.src, window.location.href);
    if (url.origin !== window.location.origin) return "";
    const assets = url.pathname.indexOf("/assets/");
    return assets >= 0 ? normalizeBasePath(url.pathname.slice(0, assets)) : "";
  } catch {
    return "";
  }
}

export function appHomeUrl(): string {
  return `${appBasePath()}/`;
}

export function appApiUrl(path: string): string {
  const base = appBasePath();
  if (/^\/api(?:[/?#]|$)/.test(path)) return `${base}${path}`;
  if (base && typeof window !== "undefined" && /^https?:\/\//i.test(path)) {
    try {
      const url = new URL(path);
      if (url.origin === window.location.origin && /^\/api(?:\/|$)/.test(url.pathname)) {
        url.pathname = `${base}${url.pathname}`;
        return url.toString();
      }
    } catch {
      // Leave malformed or external URLs to their caller.
    }
  }
  return path;
}

export function appApiPathname(pathname: string): string {
  const base = appBasePath();
  const unmounted =
    base && pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : pathname;
  return /^\/api(?:[/?#]|$)/.test(unmounted) ? unmounted : pathname;
}

export function appStorageKey(key: string): string {
  const base = appBasePath();
  return base ? `${key}::${encodeURIComponent(base)}` : key;
}
