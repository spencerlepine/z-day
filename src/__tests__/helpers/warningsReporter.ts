import type { Reporter, TestModule } from 'vitest/node';

// Prints every `annotate(message, 'warning')` from passing tests, just before the run summary.
// Vitest's default reporter only shows annotations for failed tests, so soft checks
// (problems worth seeing that must not fail the build) would otherwise be silent.
export default class WarningsReporter implements Reporter {
	onTestRunEnd(testModules: ReadonlyArray<TestModule>) {
		const lines: string[] = [];
		for (const mod of testModules)
			for (const test of mod.children.allTests())
				for (const a of test.annotations())
					if (a.type === 'warning')
						lines.push(
							`\n ⚠ ${mod.moduleId.replace(`${process.cwd()}/`, '')} > ${test.fullName}\n${a.message}`,
						);
		if (lines.length === 0) return;
		console.warn(
			`\n\x1b[33m ${'⎯'.repeat(20)} Warnings ${lines.length} ${'⎯'.repeat(20)}\x1b[0m`,
		);
		console.warn(lines.join('\n'));
	}
}
