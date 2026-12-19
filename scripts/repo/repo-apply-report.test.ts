import { describe, expect, it } from 'vitest'
import { repo_apply_report } from './repo-apply-report'
import type { DiffEntry } from './repo-diff-logic'
import type { WriteResult } from './repo-write-logic'

const REPO = 'joshuafolkken/kit'
const IN_SYNC: DiffEntry = {
	area: 'repository',
	key: 'allow_merge_commit',
	kind: 'in-sync',
	detail: 'true',
}
const TURN_OFF: DiffEntry = {
	area: 'repository',
	key: 'allow_squash_merge',
	kind: 'turn-off',
	detail: 'true → false',
}
const UNREADABLE: DiffEntry = {
	area: 'security-toggle',
	key: 'vulnerability-alerts',
	kind: 'unreadable',
	detail: 'could not be read — not necessarily off',
}
const EXTRA: DiffEntry = {
	area: 'ruleset',
	key: 'other: ruleset',
	kind: 'extra',
	detail: 'not in the definition (kept)',
}

describe('repo_apply_report.format_report', () => {
	it('prints one clean summary line when everything is in sync', () => {
		expect(repo_apply_report.format_report([IN_SYNC], REPO)).toStrictEqual([
			`  ✔ Repository settings (${REPO}): 1 in sync`,
		])
	})

	// An extra is kept and reported, never drift.
	it('keeps the summary clean beside an extra, and lists the extra', () => {
		const lines = repo_apply_report.format_report([IN_SYNC, EXTRA], REPO)

		expect(lines[0]).toBe(`  ✔ Repository settings (${REPO}): 1 in sync · 1 extra (kept)`)
		expect(lines).toContain('    · other: ruleset: not in the definition (kept)')
	})

	it('marks a turn-off as --enforce only', () => {
		const lines = repo_apply_report.format_report([IN_SYNC, TURN_OFF], REPO)

		expect(lines[0]?.startsWith('  ⚠')).toBe(true)
		expect(lines).toContain('    - allow_squash_merge: true → false [--enforce only]')
	})

	it('explains that unreadable is not off', () => {
		const lines = repo_apply_report.format_report([UNREADABLE], REPO)

		expect(lines.at(-1)).toContain('Unreadable is not off')
	})

	// The additive write leaves out a plan entry standing in for a change, so the dry run says so.
	it('marks a plan entry standing in for a change as --enforce only', () => {
		const plan: DiffEntry = { ...TURN_OFF, kind: 'plan', detail: 'plan', pending: 'change' }

		expect(repo_apply_report.format_report([plan], REPO)).toContain(
			'    ? allow_squash_merge: plan [--enforce only]',
		)
	})

	// The enforce-mode diff writes turn-offs too, so the note would be wrong there.
	it('drops the --enforce only note in the enforce-mode diff', () => {
		const lines = repo_apply_report.format_report([TURN_OFF], REPO, 'enforce')

		expect(lines).toContain('    - allow_squash_merge: true → false')
	})
})

const PATCH_REPOSITORY = 'PATCH repository'
const APPLIED: WriteResult = {
	label: PATCH_REPOSITORY,
	keys: ['allow_auto_merge'],
	status: 'applied',
	detail: '',
}
const PLAN: WriteResult = {
	label: PATCH_REPOSITORY,
	keys: ['secret_scanning'],
	status: 'plan',
	detail: 'HTTP 422 — not available on this plan',
}
const FAILED: WriteResult = {
	label: 'PUT rulesets/1',
	keys: ['main: check Lint'],
	status: 'failed',
	detail: 'HTTP 500',
}

describe('repo_apply_report.format_write_report', () => {
	it('says there was nothing to write on a run with no requests', () => {
		expect(repo_apply_report.format_write_report([], 'additive')).toStrictEqual([
			'  Repository settings writes (--apply):',
			'  ✔ No changes: nothing to write.',
		])
	})

	it('lists each write with its keys and detail, then counts them', () => {
		const lines = repo_apply_report.format_write_report([APPLIED, PLAN], 'enforce')

		expect(lines).toStrictEqual([
			'  Repository settings writes (--enforce --apply):',
			'    ✔ applied: PATCH repository (allow_auto_merge)',
			'    ? skipped (plan): PATCH repository (secret_scanning) — HTTP 422 — not available on this plan',
			'  ✔ Writes: 1 applied · 1 skipped (plan)',
		])
	})

	it('marks the summary when a write failed', () => {
		const lines = repo_apply_report.format_write_report([APPLIED, FAILED], 'additive')

		expect(lines.at(-1)).toBe('  ⚠ Writes: 1 applied · 1 failed')
	})
})
