declare global {
  interface Window {
    __BRANDBRIDGE_INLINE_ASSETS__?: Record<string, string>;
  }
}

/**
 * Resolves public local asset paths cleanly across Vite base URLs (/, /brandbridge/, ./)
 * AND offline single-file HTML builds (window.__BRANDBRIDGE_INLINE_ASSETS__),
 * while rejecting dead blob: URLs that cannot survive reloads/tabs.
 */
export function resolveAssetUrl(rawUrl: string | undefined | null, fallbackUrl = ''): string {
  const candidate = (rawUrl ?? '').trim();
  if (!candidate || candidate.startsWith('blob:')) {
    return fallbackUrl ? normalizePublicPath(fallbackUrl) : '';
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
  if (!pathStr) return '';
  if (
    pathStr.startsWith('data:') ||
    pathStr.startsWith('http://') ||
    pathStr.startsWith('https://')
  ) {
    return pathStr;
  }

  const clean = pathStr.replace(/^\.\//, '');
  const canonicalKey = clean.startsWith('/') ? clean : `/${clean}`;

  if (typeof window !== 'undefined' && window.__BRANDBRIDGE_INLINE_ASSETS__?.[canonicalKey]) {
    return window.__BRANDBRIDGE_INLINE_ASSETS__[canonicalKey];
  }

  const metaEnv = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const rawBase = metaEnv?.BASE_URL ?? '/';
  if (rawBase === './' || rawBase === '.') {
    return `.${canonicalKey}`;
  }
  const base = rawBase.replace(/\/+$/, '');
  return `${base}${canonicalKey}`;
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
