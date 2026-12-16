import { describe, expect, it } from 'vitest'
import { worktree_guard } from './worktree-guard'

// joshuafolkken/kit#2120, group 2: an unauthorized working-tree change. The silent set is the point the
// Issue's premise got wrong — an authorized stash push is a raw `git stash push -m`, not a node call —
// so the message form and the read-only forms pass, alongside `pnpm josh git` and `pnpm josh stash:pop`.

const STORE_HASH = 'ddc73bddd49e61e0dc9f9d69445131f763899db1'
const SHORT_HASH_LENGTH = 7
const REFUSES_TITLE = 'refuses %j'
const SILENT_TITLE = 'is silent on %j'

describe('worktree_guard.is_unauthorized_worktree_change — refuses', () => {
	it.each([
		'git checkout -- src/app.ts',
		'git restore src/app.ts',
		'git restore --worktree src/app.ts',
		'git stash',
		'git stash push',
		'git stash pop',
		'git stash apply',
		'git stash drop',
		'git -C /repo stash',
		'git clean -fdx',
		'git -C . clean --force',
		'true | git stash',
	])(REFUSES_TITLE, (command) => {
		expect(worktree_guard.is_unauthorized_worktree_change(command)).toBe(true)
	})

	it.each([
		'git stash push -u -m "fullrun: paused #1 for prerequisite #2"',
		'git stash push -m "fullrun new: pre-existing changes"',
		'git stash list',
		'git stash show',
		'git restore --staged src/app.ts',
		'git clean -n',
		'git checkout main',
		'git checkout -b feature',
		'pnpm josh git -y "title #1"',
		'pnpm josh stash:pop "fullrun: paused #1 for prerequisite #2"',
		'pnpm josh stash:drop "9844: uncommitted work at withdraw"',
	])(SILENT_TITLE, (command) => {
		expect(worktree_guard.is_unauthorized_worktree_change(command)).toBe(false)
	})
})

// The restore line `josh stash:drop` prints is the one `store` that passes; `apply` stays refused.
describe('worktree_guard.is_unauthorized_worktree_change — the stash:drop restore', () => {
	it.each([
		`git stash store -m '9844: uncommitted work at withdraw' ${STORE_HASH}`,
		String.raw`git stash store -m 'it'\''s $HOME' ${STORE_HASH}`,
	])(SILENT_TITLE, (command) => {
		expect(worktree_guard.is_unauthorized_worktree_change(command)).toBe(false)
	})

	it.each([
		`git stash apply ${STORE_HASH}`,
		`git stash store ${STORE_HASH}`,
		`git stash store -m 'withdraw' ${STORE_HASH.slice(0, SHORT_HASH_LENGTH)}`,
		`git stash store --message 'withdraw' ${STORE_HASH}`,
		`git stash store -m "$(whoami)" ${STORE_HASH}`,
		`git stash store -m 'withdraw' ${STORE_HASH} extra`,
	])(REFUSES_TITLE, (command) => {
		expect(worktree_guard.is_unauthorized_worktree_change(command)).toBe(true)
	})

	it('names the restore among the quiet forms', () => {
		expect(worktree_guard.ROW.about.quiet).toContain('`git stash store -m <message> <full hash>`')
	})
})

describe('worktree_guard.WORKTREE_MUTATION_REASON', () => {
	it.each([
		'unauthorized working-tree change',
		'pnpm josh stash:pop',
		// The stash push is the documented flow's, never a substitute for the refused call.
		'A documented flow stashes with `pnpm josh stash:push',
		'operating-rules.md',
		'fires on every occurrence',
		// joshuafolkken/kit#3648: the refusal has to lead to the substitution, not to a park.
		'handed-over stash',
		'record the substitution on the Issue',
		'Tier A',
		// The owner's stated reason to keep the stash is the one case that still stops.
		'unless the plan says why the owner keeps the stash: then stop and confirm',
		// joshuafolkken/kit#4988: a refused single-file checkout/restore is led to the way back — for the
		// run's own edit only, never another's uncommitted change.
		worktree_guard.SINGLE_FILE_RESTORE,
		"undo only this run's edit",
		// A refused `git stash drop` is led to the targeted, reversible discard.
		'`pnpm josh stash:drop "<message>"`, which prints the line that restores it',
	])('carries %j', (marker) => {
		expect(worktree_guard.WORKTREE_MUTATION_REASON).toContain(marker)
	})

	// `rule-value.ts` credits a refusal by its reason's first 48 characters, so the opening the reason had
	// before joshuafolkken/kit#4988 is kept for the refusals already delivered with it.
	it('keeps the former opening for the refusals already delivered', () => {
		expect(worktree_guard.ROW.former_reasons).toStrictEqual([
			'⛔ unauthorized working-tree change: `git checkout --`, `git restore`',
		])
	})

	// The guard is named by the text before the first colon (`time-transcript-line.ts`).
	it('opens with its `headline:` name', () => {
		expect(worktree_guard.WORKTREE_MUTATION_REASON).toMatch(
			/^⛔ unauthorized working-tree change: /u,
		)
	})

	// joshuafolkken/kit#4988: the single-file restore joined the reason; the stash guidance did not move.
	it('keeps the stash guidance word for word', () => {
		expect(worktree_guard.WORKTREE_MUTATION_REASON).toContain(
			'A documented flow stashes with `pnpm josh stash:push "<message>"`; a handed-over stash is ' +
				'`pnpm josh stash:pop "<message>"`; record the substitution on the Issue (Tier A) unless ' +
				'the plan says why the owner keeps the stash: then stop and confirm.',
		)
	})
})
