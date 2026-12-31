import { core_weights } from '#scripts/gate/core-weights'
import { project_checks } from '#scripts/gate/project-checks'

// Which linter a project's lint commands run: Oxlint when an `oxlint.config.ts` sits at its root,
// ESLint otherwise. Oxlint wins where both configurations exist.
//
// Oxlint reads the whole tree in seconds with no cache, so its path has none of ESLint's: no cache
// file, dependency guard, warm daemon, record reuse or second untyped pass.

type Linter = 'eslint' | 'oxlint'

function linter_of(directory: string = process.cwd()): Linter {
	return project_checks.has_config(directory, project_checks.OXLINT_CONFIGS) ? 'oxlint' : 'eslint'
}

function uses_oxlint(directory: string = process.cwd()): boolean {
	return linter_of(directory) === 'oxlint'
}

// `unix` prints nothing on a clean run, where the default format names "0 warnings" and the gate reads
// that word as a warning. A list left with no lintable file is a pass, as it is for ESLint.
function oxlint_arguments(targets: ReadonlyArray<string>): ReadonlyArray<string> {
	return ['exec', 'oxlint', ...targets, '--format=unix', '--no-error-on-unmatched-pattern']
}

// What one run of the project's linter reserves (`core_weights.MEMORY_MB`).
function memory_mb(directory: string = process.cwd()): number {
	return core_weights.MEMORY_MB[uses_oxlint(directory) ? 'oxlint' : 'lint']
}

const linter_choice = { linter_of, memory_mb, oxlint_arguments, uses_oxlint }

export type { Linter }
export { linter_choice }
