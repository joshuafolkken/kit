import { describe, expect, it } from 'vitest'
import { repo_apply_report } from './repo-apply-report'
import type { DiffEntry } from './repo-diff-logic'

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
})
