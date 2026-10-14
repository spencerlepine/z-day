/**
 * The game serves two asset trees from its URL root: `src/assets` (Vite's `publicDir`) and the
 * sprite art in `content/art-v1`, mounted at `/sprites/` by the plugin in `vite.config.ts`.
 * So `/sfx/x.ogg` is `src/assets/sfx/x.ogg` and `/sprites/hud/y.png` is `content/art-v1/hud/y.png`.
 *
 * Anything that turns a served URL back into a file (the Vite plugin, the asset tests, the map
 * tools) goes through here, so the mapping lives in one place. No Node imports: the map preview
 * runs this in the browser.
 */
export const PUBLIC_DIR = 'src/assets';
export const SPRITES_DIR = 'content/art-v1';
export const SPRITES_URL = '/sprites/';

/** The repo-relative file a served URL (`/sprites/x.png`, `/maps/y.json`) reads from. */
export function servedFile(url: string): string {
	return url.startsWith(SPRITES_URL)
		? `${SPRITES_DIR}/${url.slice(SPRITES_URL.length)}`
		: `${PUBLIC_DIR}${url}`;
}
