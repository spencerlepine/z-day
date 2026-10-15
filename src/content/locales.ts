import { loadMaps } from './yamlRegistry';

/**
 * The player-facing strings of `content/locales/`, keyed `<domain>.<id>.<field>` (`item.bread.name`,
 * `status-effect.burn.name`). A content def is declared with its key and shown with the string.
 *
 * English only, until a locale loader owns this: the one file is bundled eagerly like every other
 * registry, and a missing key throws at the first lookup so a def can never ship with a bare key as
 * its name.
 */
const LOCALES = import.meta.glob<string>('/content/locales/en.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});
const EN = loadMaps<Record<string, string>>(LOCALES).en;

/** The string a locale key names. */
export function text(key: string): string {
	const value = EN[key];
	if (value === undefined) throw new Error(`missing locale key ${key}`);
	return value;
}
