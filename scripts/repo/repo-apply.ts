import { repo_apply_report } from './repo-apply-report'
import { repo_definition } from './repo-definition'
import { repo_diff_logic, type DiffEntry } from './repo-diff-logic'
import { repo_setting } from './repo-setting'
import { repo_snapshot } from './repo-snapshot'
import { ruleset_check } from './ruleset-check'

// One repository against `repo-definition.ts`: read, compare, report. The single report `josh
// repo:apply`, `josh doctor`, `josh init` and `josh sync` print — none of them writes here.

// The required checks come from the workflows `root` has on disk, as `ruleset:check` has always
// derived them.
function inspect(repo: string | undefined, root: string): Array<DiffEntry> {
	return repo_diff_logic.diff_repo({
		settings: repo_definition.SETTINGS,
		rulesets: repo_definition.ruleset_definitions(ruleset_check.expected_in(root)),
		snapshot: repo_snapshot.read_snapshot(repo, repo_definition.SETTINGS),
		prerequisites: repo_snapshot.detect_prerequisites(root),
	})
}

// `repo` is supplied by the caller rather than resolved here: each caller already resolved it with
// the lookup its own context needs (bounded in `doctor`).
function report_repo_settings_section(repo: string | undefined, root: string): Array<DiffEntry> {
	const entries = inspect(repo, root)

	repo_setting.print_section(repo_apply_report.format_report(entries, repo))

	return entries
}

const repo_apply = { inspect, report_repo_settings_section }

export { repo_apply }
