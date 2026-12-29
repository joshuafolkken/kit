import { run_park_permission } from '#scripts/run/park/run-park-permission'
import { describe, expect, it } from 'vitest'
import { backlog_drive_parent_act } from './backlog-drive-parent-act'

const LATEST = '親（josh latest）'
const BLOCKED_BY = '親（backlog:triage --apply 9443 --blocked-by 9441）'
const NEUTRAL = '親（behavior-neutral scripts/a.test.ts, types/b.d.ts docs/c.md）'
const BLOCKED_KIND = 'blocked-by'

function park(tier: string, permission: string, pick = '1 the plan says so'): string {
	return [
		'### 選択肢',
		'1. Take the recommended act',
		`   - 層: ${tier}`,
		`   - 必要な権限: ${permission}`,
		'2. Leave it',
		'   - 層: A',
		'   - 必要な権限: なし',
		'',
		'### 推奨',
		pick,
	].join('\n')
}

// joshuafolkken/kit#9443: the parent takes a listed act a tier A or B park recommends, and leaves
// every other park to a person.
describe('backlog_drive_parent_act.pick', () => {
	it.each([
		['A', LATEST, { kind: 'latest' }],
		['B', LATEST, { kind: 'latest' }],
		['B', BLOCKED_BY, { kind: BLOCKED_KIND, blocker: '9441' }],
	])('takes tier %s with %s (ac-b2ed1035)', (tier, permission, expected) => {
		expect(backlog_drive_parent_act.pick(park(tier, permission))).toStrictEqual(expected)
	})

	it.each([
		['tier C', park('C', '人')],
		["a person's permission", park('B', '人')],
		['an unlisted act', park('B', '親（issue:close）')],
		['no recommendation', park('B', BLOCKED_BY, '推奨なし a person decides')],
		['no park', 'no park'],
	])('leaves %s to a person (ac-b2ed1035)', (_name, body) => {
		expect(backlog_drive_parent_act.pick(body)).toBeUndefined()
	})

	// joshuafolkken/kit#9485: a change every path of which is a test, a type declaration or a document.
	it('takes a behavior-neutral change whose every path checks (ac-7d2c0ee3)', () => {
		expect(backlog_drive_parent_act.pick(park('A', NEUTRAL))).toStrictEqual({
			kind: 'behavior-neutral',
			paths: ['scripts/a.test.ts', 'types/b.d.ts', 'docs/c.md'],
		})
	})

	it.each([
		['a code path among them', '親（behavior-neutral scripts/a.test.ts scripts/a.ts）'],
		['no path', '親（behavior-neutral）'],
		['a skill document', '親（behavior-neutral .claude/skills/x/SKILL.md）'],
		['a prompt document', '親（behavior-neutral prompts/review.md）'],
		['the agent instructions', '親（behavior-neutral CLAUDE.md）'],
	])('leaves a behavior-neutral change with %s to a person (ac-7d2c0ee3)', (_name, permission) => {
		expect(backlog_drive_parent_act.pick(park('A', permission))).toBeUndefined()
	})
})

function outcome(summary: string): string {
	return `\n\n<!-- josh:outcome ${JSON.stringify({ summary })} -->`
}

const OUTCOME_WAIT = outcome('pnpm josh backlog:triage --apply 9533 --blocked-by 9537')

// joshuafolkken/kit#9551: the act a park writes in its `josh:outcome` rather than its permission line,
// and the extra final review round a spent, stale review asks for.
// joshuafolkken/kit#10062: recording only the first would requeue the child while the rest are open.
describe('backlog_drive_parent_act.pick — several blockers', () => {
	it.each([['9441,9442'], ['9441, 9442']])('leaves --blocked-by %s to a person', (blockers) => {
		const permission = `親（backlog:triage --apply 9443 --blocked-by ${blockers}）`

		expect(backlog_drive_parent_act.pick(park('B', permission))).toBeUndefined()
	})
})

describe('backlog_drive_parent_act.pick — other ways to write the act', () => {
	it.each([
		['no permission', park('A', 'なし') + OUTCOME_WAIT],
		["the parent's bare permission", park('A', '親') + OUTCOME_WAIT],
	])('takes a wait named only in the outcome, with %s (ac-3180648d)', (_name, body) => {
		expect(backlog_drive_parent_act.pick(body)).toStrictEqual({
			kind: BLOCKED_KIND,
			blocker: '9537',
		})
	})

	it('takes one more final review round named in the permission line (ac-7cdef8eb)', () => {
		const body = park('A', '親（pnpm josh run:park 9538 --clear）')

		expect(backlog_drive_parent_act.pick(body)).toStrictEqual({ kind: 'review-round' })
	})

	it('reads no review round from the plain resume an outcome names (ac-7cdef8eb)', () => {
		const body = park('A', '親') + outcome('pnpm josh run:park 9538 --clear')

		expect(backlog_drive_parent_act.pick(body)).toBeUndefined()
	})

	it("leaves a person's pick to a person, whatever its outcome names (ac-3180648d)", () => {
		expect(backlog_drive_parent_act.pick(park('B', '人') + OUTCOME_WAIT)).toBeUndefined()
	})
})

// A vocabulary form with its placeholders filled the way a parking child writes it.
function filled(form: string): string {
	return form
		.replace('<N>', '9587')
		.replace('<M>', '9537')
		.replace('<path>', 'docs/a.md')
		.replace(' …', '')
}

const DRIVEN = Object.entries(run_park_permission.PARENT_FORMS).filter(([, form]) => form.driven)

// joshuafolkken/kit#9587: every act the vocabulary marks as the driver's is one the driver reads, so a
// form added to the list without its reading fails here.
describe('backlog_drive_parent_act.pick — the shared vocabulary', () => {
	it.each(DRIVEN)('reads the %s form (ac-4f8e86bb, ac-5da39d3c)', (_key, form) => {
		const permission = filled(run_park_permission.form_of(form))

		expect(backlog_drive_parent_act.pick(park('A', permission))).toBeDefined()
	})

	it('names the review round and the wait among the driven forms (ac-5da39d3c)', () => {
		expect(DRIVEN.map(([key]) => key)).toStrictEqual(['latest', 'neutral', 'review', 'blocked'])
	})

	it("leaves the parent's bare permission with no act to the parent session (ac-b1da7c5c)", () => {
		expect(backlog_drive_parent_act.pick(park('A', '親'))).toBeUndefined()
	})
})
