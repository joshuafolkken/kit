import { project_checks } from '#scripts/gate/project-checks'

// Which linter a project's lint commands run: Oxlint when an `oxlint.config.ts` sits at its root,
// ESLint otherwise. Oxlint wins where both configurations exist.
//
// Oxlint reads the whole tree in seconds with no cache, so its path has none of ESLint's: no cache
// file, dependency guard, warm daemon, record reuse or second untyped pass.

type Linter = 'eslint' | 'oxlint'

const OXLINT_CONFIG = 'oxlint.config.ts'

function linter_of(directory: string = process.cwd()): Linter {
	return project_checks.has_config(directory, [OXLINT_CONFIG]) ? 'oxlint' : 'eslint'
}

function uses_oxlint(directory: string = process.cwd()): boolean {
	return linter_of(directory) === 'oxlint'
}

// `unix` prints nothing on a clean run, where the default format names "0 warnings" and the gate reads
// that word as a warning. A list left with no lintable file is a pass, as it is for ESLint.
function oxlint_arguments(targets: ReadonlyArray<string>): ReadonlyArray<string> {
	return ['exec', 'oxlint', ...targets, '--format=unix', '--no-error-on-unmatched-pattern']
}

const linter_choice = { linter_of, oxlint_arguments, uses_oxlint }

export type { Linter }
export { linter_choice }
