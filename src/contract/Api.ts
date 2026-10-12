/**
 * Api — the one registry every `window.__zdayAgent` command is declared in, and the handle and
 * `help()` text built from it. A command is declared once (path, summary, args, returns, which
 * run modes get it), so the handle, the argument checks and the help can never drift apart.
 *
 * Paths are dotted: `observe` sits on the handle, `debug.player.teleport` on `handle.debug.player`.
 * Commands are additive: add new ones freely, but never rename one or change its arguments in
 * place — a driver written against the old shape must keep working, or fail loudly.
 */
import { RunMode } from '../RunMode';

/** An argument's type: a primitive, a free-form object, or one of a fixed list of strings. */
export type ArgType =
	'number' | 'integer' | 'string' | 'boolean' | 'object' | readonly string[];

export interface ArgSpec {
	name: string;
	type: ArgType;
	summary: string;
	/** May be left out (or `undefined`); the command applies its own default. */
	optional?: boolean;
}

export interface CommandSpec {
	/** Dotted path on the handle, e.g. `debug.world.travel`. */
	path: string;
	summary: string;
	args: readonly ArgSpec[];
	/** What it hands back, in words or a TypeScript-ish shape. */
	returns: string;
	/** The run modes whose handle carries it. */
	modes: readonly RunMode[];
	run: (...args: never[]) => unknown;
}

/** The machine-readable description of one command, as `schema()` returns it. */
export interface CommandSchema {
	path: string;
	signature: string;
	summary: string;
	args: { name: string; type: string; optional: boolean; summary: string }[];
	returns: string;
}

const typeName = (type: ArgType): string =>
	typeof type === 'string' ? type : type.map((v) => `'${v}'`).join(' | ');

function signature(spec: CommandSpec): string {
	const args = spec.args.map(
		(a) => `${a.name}${a.optional ? '?' : ''}: ${typeName(a.type)}`,
	);
	return `${spec.path}(${args.join(', ')})`;
}

function checkArg(spec: CommandSpec, arg: ArgSpec, value: unknown) {
	if (value === undefined) {
		if (arg.optional) return;
		throw new Error(`${signature(spec)}: ${arg.name} is required`);
	}
	const { type } = arg;
	const ok =
		typeof type !== 'string'
			? typeof value === 'string' && type.includes(value)
			: type === 'integer'
				? Number.isInteger(value)
				: type === 'number'
					? typeof value === 'number' && Number.isFinite(value)
					: type === 'object'
						? typeof value === 'object' && value !== null
						: typeof value === type;
	if (!ok)
		throw new Error(
			`${signature(spec)}: ${arg.name} must be ${typeName(type)}, got ${JSON.stringify(value)}`,
		);
}

/** Wraps a command's `run` so a bad argument throws a message naming the signature. */
function checked(spec: CommandSpec): (...args: unknown[]) => unknown {
	const run = spec.run as (...args: unknown[]) => unknown;
	return (...args) => {
		if (args.length > spec.args.length)
			throw new Error(
				`${signature(spec)}: takes ${spec.args.length} argument(s), got ${args.length}`,
			);
		spec.args.forEach((arg, i) => checkArg(spec, arg, args[i]));
		return run(...args);
	};
}

export function schemaOf(spec: CommandSpec): CommandSchema {
	return {
		path: spec.path,
		signature: signature(spec),
		summary: spec.summary,
		args: spec.args.map((a) => ({
			name: a.name,
			type: typeName(a.type),
			optional: a.optional === true,
			summary: a.summary,
		})),
		returns: spec.returns,
	};
}

/**
 * `help()`'s text. No path: every top-level command and a one-line count per namespace. A
 * namespace: its commands' signatures and summaries. A command: everything about it.
 */
export function helpText(
	commands: readonly CommandSpec[],
	mode: RunMode,
	path = '',
): string {
	const exact = commands.find((c) => c.path === path);
	if (exact) {
		const s = schemaOf(exact);
		const args = s.args.length
			? s.args
					.map(
						(a) =>
							`  ${a.name}${a.optional ? '?' : ''}: ${a.type} — ${a.summary}`,
					)
					.join('\n')
			: '  (none)';
		return `${s.signature}\n${s.summary}\nargs:\n${args}\nreturns: ${s.returns}`;
	}
	const prefix = path ? `${path}.` : '';
	const under = commands.filter((c) => c.path.startsWith(prefix));
	if (under.length === 0)
		throw new Error(
			`help('${path}'): no such command or namespace in ${mode} mode; call help() for the list`,
		);
	const lines: string[] = [];
	const namespaces = new Map<string, number>();
	for (const c of under) {
		const rest = c.path.slice(prefix.length);
		const dot = rest.indexOf('.');
		// Below the top level a namespace lists its whole subtree, so one call shows it all.
		if (dot === -1 || path) lines.push(`${signature(c)} — ${c.summary}`);
		else {
			const ns = prefix + rest.slice(0, dot);
			namespaces.set(ns, (namespaces.get(ns) ?? 0) + 1);
		}
	}
	for (const [ns, n] of namespaces)
		lines.push(`${ns}.* — ${n} commands; help('${ns}')`);
	const header = path
		? `${path} (${mode} mode)`
		: `Z-Day agent API (${mode} mode). help('<path>') details one command or namespace; schema() is the JSON form.`;
	return [header, ...lines.map((l) => `  ${l}`)].join('\n');
}

/**
 * The plain-object handle for `mode`: each command it carries at its dotted path, argument-checked,
 * plus `help(path?)` and `schema()` describing exactly that set.
 */
export function buildHandle(
	commands: readonly CommandSpec[],
	mode: RunMode,
): Record<string, unknown> {
	const own = commands.filter((c) => c.modes.includes(mode));
	const described: CommandSpec[] = [
		...own,
		{
			path: 'help',
			summary:
				'Lists the commands this mode has, or details one command or namespace.',
			args: [
				{
					name: 'path',
					type: 'string',
					optional: true,
					summary:
						"a command or namespace, e.g. 'debug' or 'debug.world.travel'",
				},
			],
			returns: 'string',
			modes: [mode],
			run: ((path?: string) => helpText(described, mode, path)) as never,
		},
		{
			path: 'schema',
			summary: 'Every command this mode has, machine-readable.',
			args: [],
			returns: 'CommandSchema[]',
			modes: [mode],
			run: (() => described.map(schemaOf)) as never,
		},
	];
	const handle: Record<string, unknown> = {};
	for (const spec of described) {
		const parts = spec.path.split('.');
		let node = handle;
		for (const part of parts.slice(0, -1))
			node = (node[part] ??= {}) as Record<string, unknown>;
		node[parts[parts.length - 1]] = checked(spec);
	}
	return handle;
}
