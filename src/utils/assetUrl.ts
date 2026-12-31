/**
 * Resolves public local asset paths cleanly across Vite base URLs,
 * rejecting dead blob: URLs that cannot survive reloads/tabs.
 */
export function resolveAssetUrl(rawUrl: string | undefined | null, fallbackUrl: string): string {
  const candidate = (rawUrl ?? '').trim();
  if (!candidate || candidate.startsWith('blob:')) {
    return normalizePublicPath(fallbackUrl);
  }
  if (
    candidate.startsWith('data:') ||
    candidate.startsWith('http://') ||
    candidate.startsWith('https://')
  ) {
    return candidate;
  }
  return normalizePublicPath(candidate);
}

function normalizePublicPath(pathStr: string): string {
  const clean = pathStr.replace(/^\.\//, '');
  const metaEnv = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const base = (metaEnv?.BASE_URL ?? '/').replace(/\/+$/, '');
  if (clean.startsWith('/')) {
    return `${base}${clean}`;
  }
  return `${base}/${clean}`;
}

export function buildAssetFallbackChain(
  primaryUrl: string | undefined | null,
  secondaryUrl: string | undefined | null,
  defaultUrl: string,
): string[] {
  const list = [
    primaryUrl ? resolveAssetUrl(primaryUrl, defaultUrl) : null,
    secondaryUrl ? resolveAssetUrl(secondaryUrl, defaultUrl) : null,
    resolveAssetUrl(defaultUrl, defaultUrl),
  ].filter((x): x is string => Boolean(x));

  return Array.from(new Set(list));
}
