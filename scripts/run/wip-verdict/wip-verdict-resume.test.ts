import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { wip_verdict_record, type VerdictRecord } from './wip-verdict-record'
import { wip_verdict_resume } from './wip-verdict-resume'

// joshuafolkken/kit#9302: a later review resumes from the tree a wip verdict recorded.

const BRANCH = 'wip/x'
const BASE = 'd'.repeat(40)
const CREATED_AT = '2026-12-02T00:00:00.000Z'
const FILES = { 'a.ts': 'digest' }
const RECORD: VerdictRecord = {
	tree: 'a'.repeat(40),
	inputs: 'inputs',
	branch: BRANCH,
	base: BASE,
	files: FILES,
	gate: { taken_at: CREATED_AT, checks: ['lint'] },
	review: { rounds: 1, findings: ['fixed bug-risks:high:a.ts:1'] },
	created_at: CREATED_AT,
}

const create_directory = temporary_directory()

function common_with(record: VerdictRecord): string {
	const common = create_directory('wip-verdict-resume-')

	wip_verdict_record.write(record, common)

	return common
}

describe('wip_verdict_resume.resume_point', () => {
	it("resumes from the record's file map, base and time", () => {
		expect(wip_verdict_resume.resume_point(BRANCH, common_with(RECORD))).toStrictEqual({
			taken_at: CREATED_AT,
			files: FILES,
			base: BASE,
		})
	})

	it('reads the whole change without a file map', () => {
		const common = common_with({ ...RECORD, files: undefined })

		expect(wip_verdict_resume.resume_point(BRANCH, common)).toBeUndefined()
	})

	it('reads the whole change while a recorded finding is open', () => {
		const review = { rounds: 1, findings: ['bug-risks:high:a.ts:1'] }

		expect(
			wip_verdict_resume.resume_point(BRANCH, common_with({ ...RECORD, review })),
		).toBeUndefined()
	})

	it('reads the whole change on another branch', () => {
		expect(wip_verdict_resume.resume_point('wip/other', common_with(RECORD))).toBeUndefined()
	})
})
