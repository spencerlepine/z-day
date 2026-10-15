import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const REPO_ROOT = join(__dirname, '..', '..');
const ITEMS_ART = 'content/art/items';
const PROJECTILES_ART = 'content/art/world/shared/projectiles';

/**
 * The frame names of the sheets SpriteAtlas globs for item icons and in-flight projectiles. An unknown frame is
 * no error at runtime (`spriteAtlas.getTexture` returns null and nothing is drawn), so content naming one is
 * checked against this.
 */
export function itemAndProjectileFrames(): Set<string> {
	const sheets = [
		...readdirSync(join(REPO_ROOT, ITEMS_ART), { withFileTypes: true })
			.filter((d) => d.isDirectory())
			.flatMap(({ name }) =>
				readdirSync(join(REPO_ROOT, ITEMS_ART, name)).map((f) =>
					join(ITEMS_ART, name, f),
				),
			),
		...readdirSync(join(REPO_ROOT, PROJECTILES_ART)).map((f) =>
			join(PROJECTILES_ART, f),
		),
	].filter(
		(f) => f.endsWith('.json') && !f.endsWith('sprite-placeholder.json'),
	);
	return new Set(
		sheets.flatMap((f) =>
			Object.keys(
				(
					JSON.parse(readFileSync(join(REPO_ROOT, f), 'utf8')) as {
						frames?: object;
					}
				).frames ?? {},
			),
		),
	);
}
