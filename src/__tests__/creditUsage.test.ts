import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { parse } from 'yaml';
import { PUBLIC_DIR, SPRITE_MOUNTS } from '../../content/servedPaths';

const REPO_ROOT = join(__dirname, '..', '..');
const ASSET_DIRS = [PUBLIC_DIR, ...SPRITE_MOUNTS.map((m) => m.dir)].map((dir) =>
	join(REPO_ROOT, dir),
);
const CREDIT_FILE_RE = /(^|\/)\d{3}_CREDIT\.txt$/;

function walk(dir: string, out: string[] = []): string[] {
	for (const entry of readdirSync(dir)) {
		const file = join(dir, entry);
		if (statSync(file).isDirectory()) walk(file, out);
		else out.push(file);
	}
	return out;
}

describe('asset credits', () => {
	it('includes every standardized credit record in Credits', () => {
		const credits = readFileSync(
			join(REPO_ROOT, 'content', 'data', 'credits.yaml'),
			'utf8',
		);
		const shown = (parse(credits) as { text?: string }[])
			.map((c) => c.text ?? '')
			.join('\n');
		const creditFiles = ASSET_DIRS.flatMap((dir) =>
			walk(dir).filter((file) =>
				CREDIT_FILE_RE.test(
					file
						.slice(dir.length + 1)
						.split(/[\\/]/)
						.join('/'),
				),
			),
		);

		for (const creditFile of creditFiles) {
			const credit = readFileSync(creditFile, 'utf8').trim();
			expect(
				credit,
				`${creditFile} must contain an official one-line credit`,
			).toMatch(/^[^\r\n]+$/);
			expect(
				shown,
				`${creditFile} is missing from credits.yaml: ${credit}`,
			).toContain(credit);
		}
	});
});
