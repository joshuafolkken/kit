import { repo_apply_report } from './repo-apply-report'
import { repo_definition, type RulesetDefinition, type SettingDefinition } from './repo-definition'
import {
	repo_diff_logic,
	type ApplyMode,
	type DiffEntry,
	type RepoSnapshot,
} from './repo-diff-logic'
import { repo_setting } from './repo-setting'
import { repo_snapshot } from './repo-snapshot'
import { ruleset_check } from './ruleset-check'

// One repository against `repo-definition.ts`: read, compare, report. The single report `josh
// repo:apply`, `josh doctor`, `josh init` and `josh sync` print — none of them writes here; the
// writes are `repo-write.ts`'s.

// What one read found and what it was compared against — the input a write is planned from.
interface RepoState {
	settings: ReadonlyArray<SettingDefinition>
	rulesets: ReadonlyArray<RulesetDefinition>
	snapshot: RepoSnapshot
	entries: Array<DiffEntry>
}

// The required checks come from the workflows `root` has on disk, as `ruleset:check` has always
// derived them.
function read_state(repo: string | undefined, root: string): RepoState {
	const settings = repo_definition.SETTINGS
	const rulesets = repo_definition.ruleset_definitions(ruleset_check.expected_in(root))
	const snapshot = repo_snapshot.read_snapshot(repo, settings)
	const prerequisites = repo_snapshot.detect_prerequisites(root)
	const entries = repo_diff_logic.diff_repo({ settings, rulesets, snapshot, prerequisites })

	return { settings, rulesets, snapshot, entries }
}

function inspect(repo: string | undefined, root: string): Array<DiffEntry> {
	return read_state(repo, root).entries
}

// `repo` is supplied by the caller rather than resolved here: each caller already resolved it with
// the lookup its own context needs (bounded in `doctor`).
function report_repo_settings_section(
	repo: string | undefined,
	root: string,
	mode: ApplyMode = 'additive',
): Array<DiffEntry> {
	const entries = inspect(repo, root)

	repo_setting.print_section(repo_apply_report.format_report(entries, repo, mode))

	return entries
}

const repo_apply = { read_state, inspect, report_repo_settings_section }

export type { RepoState }
export { repo_apply }
