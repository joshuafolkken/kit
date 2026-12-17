// **The gate's check names, in a module that imports nothing** (joshuafolkken/kit#5177). Most readers of
// `gate-plan.ts` wanted only these strings, and importing the plan for them tied every such reader into
// the plan's own imports — so a change to the plan reached most of the test suite. The plan builds its
// checks from these; a reader that needs only a name imports this leaf.

const LINT_LABEL = 'lint'
// The `josh` command `check:related` lints with, whose green also writes the gate's `lint` record.
const LINT_TARGET = 'lint:related'
const TYPE_CHECK_LABEL = 'check'
// The `josh` command the gate's type check runs, shared with `check:related` so the scoped check runs the same one.
const TYPE_CHECK_TARGET = 'check'
const SPELL_CHECK_LABEL = 'cspell'
const SPELL_CHECK_TARGET = 'cspell:dot'
const UNIT_LABEL = 'test:unit'
const UNIT_TARGET = 'test:related'
const BEHAVIOR_LABEL = 'behavior'
const METRICS_LABEL = 'metrics'
// Also the record of `lint:related`'s whole-tree unused members scan: both run the same scan over the
// same inputs, so one green answers for either (`lint-related-reuse.ts`).
const EXPORTS_LABEL = 'exports'
// Not a gate step: the guard-test slice `run:chain` and ship's pre-detach run, which records its green
// under this label alone (`run-chain-reuse.ts`), never answering for the gate's `test:unit`.
const GUARD_TESTS_LABEL = 'guard-tests'
// Not a gate step: the eslint half of the gate's `lint`, which records its green under this label alone
// so a change eslint does not read reuses it (`eslint-reuse.ts`, joshuafolkken/kit#9492).
const ESLINT_LABEL = 'eslint'
// Not a gate step: the structural guard tests `lint:related` runs beside its lint, recording their green
// under this label alone (`lint-related-reuse.ts`, joshuafolkken/kit#9499).
const STRUCTURAL_LABEL = 'structural'
const LOCKFILE_LABEL = 'lockfile'

// The checks whose warnings must survive the green record: eslint (the `lint` step and its `eslint`
// record) and svelte-check (the `check` step) both exit 0 while reporting per-tree warnings a developer
// needs to see again, so reusing a record taken from such a run would hide them. Every other step's
// warning-shaped output — a Vite config deprecation printed by `test:unit`, say — is not a per-tree
// finding and repeats every run, so it must not withhold the record. `has_checker_warning` narrows
// the withholding path down to these.
const WARNING_CHECKER_LABELS: ReadonlyArray<string> = [LINT_LABEL, ESLINT_LABEL, TYPE_CHECK_LABEL]

const gate_labels = {
	BEHAVIOR_LABEL,
	ESLINT_LABEL,
	EXPORTS_LABEL,
	GUARD_TESTS_LABEL,
	LINT_LABEL,
	LINT_TARGET,
	LOCKFILE_LABEL,
	METRICS_LABEL,
	SPELL_CHECK_LABEL,
	SPELL_CHECK_TARGET,
	STRUCTURAL_LABEL,
	TYPE_CHECK_LABEL,
	TYPE_CHECK_TARGET,
	UNIT_LABEL,
	UNIT_TARGET,
	WARNING_CHECKER_LABELS,
}

export { gate_labels }
