import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { git_location_environment } from '#scripts/git/git-location-environment'
import { package_path } from '#scripts/init/init-paths'
import { run_cut_handoff } from '#scripts/run/cut/run-cut-handoff'
import { temporary_directory } from '#tools/test/temporary-directory'
import { execaSync } from 'execa'
import { describe, expect, it } from 'vitest'

const GIT = 'git'
const GITIGNORE = '.gitignore'
const GITIGNORES = [GITIGNORE, 'templates/gitignore']
const make_directory = temporary_directory()
// Under the pre-push hook git exports GIT_DIR / GIT_INDEX_FILE, which beat `cwd` — cleared so each
// call answers about the scratch repository instead of the checkout the hook is firing in.
const SCRATCH_ENVIRONMENT = git_location_environment.location_free_environment()
const NO_GLOBAL_EXCLUDES = ['-c', `core.excludesFile=${os.devNull}`]

function is_ignored_by(gitignore_source: string, relative_path: string): boolean {
	const root = make_directory('josh-gitignore-')

	execaSync(GIT, ['init', '--quiet'], { cwd: root, env: SCRATCH_ENVIRONMENT })
	copyFileSync(package_path(gitignore_source), path.join(root, GITIGNORE))

	return (
		// The machine's global excludes file is pointed away, so only the file under test answers.
		execaSync(GIT, [...NO_GLOBAL_EXCLUDES, 'check-ignore', '--quiet', relative_path], {
			cwd: root,
			env: SCRATCH_ENVIRONMENT,
			reject: false,
		}).exitCode === 0
	)
}

// .josh/tmp/ holds any agent's throwaway drafts (Issue / PR bodies, plans, handoffs, logs), and
// .claude/tmp/ the ones written before it; the distributed template carries the rule to every
// consumer through josh sync.
describe.each(GITIGNORES)('%s', (gitignore_source) => {
	it.each([
		'.josh/tmp/4091-decision.md',
		'.josh/tmp/pr-body-1.md',
		'.josh/tmp/nested/plan.md',
		'.claude/tmp/handoff-1.json',
		'.claude/tmp/nested/plan.md',
	])('ignores %s', (relative_path) => {
		expect(is_ignored_by(gitignore_source, relative_path)).toBe(true)
	})

	// joshuafolkken/kit#4634: the machine-local allowlist names local commands and paths, so a checkout
	// with no global ignore must not commit it.
	it('ignores the machine-local .claude/settings.local.json', () => {
		expect(is_ignored_by(gitignore_source, '.claude/settings.local.json')).toBe(true)
	})

	// Claude Code subagent worktrees: untracked they fail `pnpm publish`'s git checks and risk `git add -A`.
	it('ignores Claude Code subagent worktrees', () => {
		expect(is_ignored_by(gitignore_source, '.claude/worktrees/agent-1/package.json')).toBe(true)
	})

	it('keeps the rest of .claude/ tracked', () => {
		expect(is_ignored_by(gitignore_source, '.claude/settings.json')).toBe(false)
	})

	// The names run handoff notes were once written under, beside the code they were committed with
	// (joshuafolkken/kit#3603); `HANDOFF_PATH` is where one is written now.
	it.each([
		'.git-handoff-3360.json',
		'.josh-handoff-3399.json',
		'.josh/handoff-3502.json',
		run_cut_handoff.HANDOFF_PATH,
	])('ignores the run handoff note %s', (relative_path) => {
		expect(is_ignored_by(gitignore_source, relative_path)).toBe(true)
	})

	it.each(['.josh/metrics-accepted/1.json', '.josh/observations/1.md'])(
		'keeps the rest of .josh/ tracked: %s',
		(relative_path) => {
			expect(is_ignored_by(gitignore_source, relative_path)).toBe(false)
		},
	)
})

// joshuafolkken/kit#9833: the run timing history was retired with `josh time`, so no rule for it stays.
describe.each(GITIGNORES)('%s retired rules', (gitignore_source) => {
	it('carries no rule for .time-history.jsonl', () => {
		expect(readFileSync(package_path(gitignore_source), 'utf8')).not.toContain(
			'.time-history.jsonl',
		)
	})
})

// An ignore rule does not untrack a file already committed, so the rule alone would leave the notes
// in the repository.
describe('the checkout', () => {
	it('tracks no file its own .gitignore ignores', () => {
		const listed = execaSync(GIT, ['ls-files', '--cached', '--ignored', '--exclude-standard'], {
			cwd: package_path('.'),
			env: SCRATCH_ENVIRONMENT,
		})

		// The index still lists a file deleted but not yet committed; one that is gone is not kept. An
		// empty listing splits into one empty name, which resolves to the package root and exists.
		const kept = listed.stdout
			.split('\n')
			.filter((file) => file !== '' && existsSync(package_path(file)))

		expect(kept).toEqual([])
	})
})
