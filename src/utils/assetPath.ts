/**
 * Resolves a root-relative asset path (`/sfx/...`, `/sprites/...`) against the
 * document base so it works under both the dev server and the `file://` protocol
 * used by the NW.js desktop build.
 *
 * Under `file://` a leading `/` resolves to the filesystem root, so every
 * root-relative asset path must be rebased onto `document.baseURI`. Applied at
 * the loader choke points (fetch / Assets.load / new Howl) rather than at each
 * of the ~100 path literals, so the literals stay readable.
 *
 * Already-absolute URLs (http:, https:, file:, data:, blob:) pass through
 * untouched, and the function is idempotent.
 */
export function resolveAssetPath(path: string): string {
  if (!path) return path;
  if (/^[a-z][a-z0-9+.-]*:/i.test(path)) return path;
  if (!path.startsWith('/')) return path;
  return new URL(path.slice(1), document.baseURI).href;
}
