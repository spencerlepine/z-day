/**
 * The game serves its asset trees from its URL root: `src/assets` (Vite's `publicDir`) plus the sprite
 * art and audio mounted by the plugin in `vite.config.ts`: `content/art` served at `/art/`, `content/audio`
 * served at `/audio/`.
 * So `/audio/sfx/x.ogg` is `content/audio/sfx/x.ogg` and `/art/ui/z.png` is `content/art/ui/z.png`.
 *
 * Anything that turns a served URL back into a file (the Vite plugin, the asset tests, the map
 * tools) goes through here, so the mapping lives in one place. No Node imports: the map preview
 * runs this in the browser.
 */
export const PUBLIC_DIR = 'src/assets';
export const ART_DIR = 'content/art';
export const ART_URL = '/art/';
export const AUDIO_DIR = 'content/audio';
export const AUDIO_URL = '/audio/';
/** The ground tileset registry: every terrain sheet's gids, layout and `image` (its file, wherever it lives). */
export const GROUND_TILESETS = `${ART_DIR}/world/tilesets.json`;
/**
 * Where tile object sheets (`objects` + `firstgid`) live: anywhere under content/art's `world/` (searched
 * recursively). Tools find a sheet by its name (`ledges` -> `ledges.json`) in these, never by a fixed
 * folder, so a sheet can move between them.
 */
export const OBJECT_SHEET_DIRS: ReadonlyArray<string> = [`${ART_DIR}/world`];

/** Every content tree mounted beside the publicDir: its URL prefix and the repo folder it serves. */
export const SPRITE_MOUNTS: ReadonlyArray<{ url: string; dir: string }> = [
	{ url: ART_URL, dir: ART_DIR },
	{ url: AUDIO_URL, dir: AUDIO_DIR },
];

/** The repo-relative file a served URL (`/art/y.png`, `/maps/z.json`) reads from. */
export function servedFile(url: string): string {
	const mount = SPRITE_MOUNTS.find((m) => url.startsWith(m.url));
	return mount
		? `${mount.dir}/${url.slice(mount.url.length)}`
		: `${PUBLIC_DIR}${url}`;
}

/**
 * The URL a sheet's `image` is served at. A sheet names its image either relative to itself
 * (`"image": "rock.png"`) or as the full URL (`"/art/..."`). `sheetPath` is the sheet's repo path as an
 * `import.meta.glob` key (`/content/art/world/x/rock.json`).
 */
export function sheetImageUrl(sheetPath: string, image: string): string {
	if (image.startsWith('/')) return image;
	const file = `${sheetPath.slice(1, sheetPath.lastIndexOf('/') + 1)}${image}`;
	const mount = SPRITE_MOUNTS.find((m) => file.startsWith(`${m.dir}/`));
	return mount ? `${mount.url}${file.slice(mount.dir.length + 1)}` : `/${file}`;
}
