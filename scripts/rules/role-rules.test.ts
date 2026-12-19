import type { LedgerLine } from '#scripts/hooks/hook-ledger-read'
import { describe, expect, it } from 'vitest'
import { guard_rule_rows } from './guard-rule-rows'
import { role_rules } from './role-rules'
import type { StopRule } from './stop-rule-rows'

const LONG_BRIEF = 'x'.repeat(400)
const UNKNOWN_RULE = 'unknown rule'
const NO_ROWS: ReadonlyArray<StopRule> = []
const OLD_NAME = 'direct git status'
const STATUS_ID = 'direct-git-status'
const TOP_COUNT = 10
const SED_ID = 'sed-in-place'
const SED_NAME = 'unsafe `sed -i`'
const SED_REASON = `⛔ ${SED_NAME}: it can rewrite a line you did not mean to. Use the Edit tool.`

function line(rule: string, overrides: Partial<LedgerLine> = {}): LedgerLine {
	return {
		at: '2026-12-10T00:00:00.000Z',
		hook: 'pretool-guard',
		rule,
		tool: 'Bash',
		session: 's1',
		command: 'ls',
		role: 'worker',
		agent_type: '',
		agent_id: '',
		is_notice: false,
		...overrides,
	}
}

function row(id: string, brief = `${id} call → run ${id}`): StopRule {
	return { id, about: { title: id, topic: `topic of ${id}`, fires: 'it fires', brief, quiet: '' } }
}

describe('role_rules.role_key', () => {
	it('keys a line by its agent type, then its launcher role, then the main thread', () => {
		expect(role_rules.role_key(line('a', { agent_type: 'producer' }))).toBe('producer')
		expect(role_rules.role_key(line('a', { agent_type: '' }))).toBe('worker')
		expect(role_rules.role_key(line('a', { agent_type: '', role: '' }))).toBe('main')
	})

	it('keys a line written before agent_type was recorded only by its launcher role', () => {
		expect(role_rules.role_key(line('a', { agent_type: undefined }))).toBe('worker')
		expect(role_rules.role_key(line('a', { agent_type: undefined, role: '' }))).toBeUndefined()
	})
})

describe('role_rules.tally', () => {
	it('counts the first refusal per agent and rule, and the later ones as repeats', () => {
		const lines = [
			line('batching'),
			line('batching'),
			line('batching', { session: 's2' }),
			line('investigation'),
		]

		expect(role_rules.tally(lines, NO_ROWS)).toStrictEqual([
			{ key: 'worker', rule: 'batching', first: 2, repeat: 1 },
			{ key: 'worker', rule: 'investigation', first: 1, repeat: 0 },
		])
	})

	it('drops a line no role can be read off', () => {
		const lines = [line('a', { agent_type: undefined, role: '' })]

		expect(role_rules.tally(lines, NO_ROWS)).toStrictEqual([])
	})

	it('drops a demoted notice, as it is no refusal', () => {
		expect(role_rules.tally([line('a', { is_notice: true })], NO_ROWS)).toStrictEqual([])
	})

	// An old spaced name and its row id are one rule: the second is a repeat, not a new first.
	it('merges an old spaced name and its row id into the id', () => {
		const lines = [line(OLD_NAME), line(STATUS_ID)]

		expect(role_rules.tally(lines, [row(STATUS_ID)])).toStrictEqual([
			{ key: 'worker', rule: STATUS_ID, first: 1, repeat: 1 },
		])
	})

	it('merges the name the ledger derives from the reason and the row id into the id', () => {
		const lines = [line(SED_NAME), line(SED_ID)]

		expect(role_rules.tally(lines, [{ ...row(SED_ID), reason: SED_REASON }])).toStrictEqual([
			{ key: 'worker', rule: SED_ID, first: 1, repeat: 1 },
		])
	})
})

describe('role_rules.goals_of', () => {
	it('sums first refusals on listed rules and every repeat', () => {
		const lines = [line('batching'), line('batching'), line('investigation')]
		const tallies = role_rules.tally(lines, NO_ROWS)
		const listed = new Map([['worker', ['batching']]])

		expect(role_rules.goals_of(tallies, listed, NO_ROWS)).toStrictEqual({
			listed_first: 1,
			repeat: 1,
		})
	})

	it('matches a file listing the old spaced name against the id', () => {
		const rows = [row(STATUS_ID)]
		const tallies = role_rules.tally([line(STATUS_ID)], rows)
		const listed = new Map([['worker', [OLD_NAME]]])

		expect(role_rules.goals_of(tallies, listed, rows).listed_first).toBe(1)
	})
})

describe('role_rules.files_of', () => {
	it('writes one file per role from the rows rule:list names, ranked by first refusals', () => {
		const rows = [row('batching'), row('investigation')]
		const lines = [
			line('investigation'),
			line('batching'),
			line('batching', { session: 's2' }),
			line(UNKNOWN_RULE),
		]
		const [file] = role_rules.files_of(role_rules.tally(lines, rows), rows)

		expect(file?.key).toBe('worker')
		expect(file?.text).toContain('- `batching`: batching call → run batching\n- `investigation`')
		expect(file?.text).not.toContain(UNKNOWN_RULE)
		expect(file?.text).not.toContain('topic of')
	})

	it('drops lines from the bottom to fit the byte limit, and gives the same text again', () => {
		const ids = Array.from({ length: 12 }, (_, index) => `rule-${String(index)}`)
		const rows = ids.map((id) => row(id, LONG_BRIEF))
		const tallies = role_rules.tally(
			ids.map((id) => line(id)),
			rows,
		)
		const [file] = role_rules.files_of(tallies, rows)

		expect(Buffer.byteLength(file?.text ?? '')).toBeLessThanOrEqual(role_rules.BYTE_LIMIT)
		expect(file?.text).toContain('`rule-0`')
		expect(role_rules.files_of(tallies, rows)).toStrictEqual([file])
	})
})

describe('role_rules.files_of — rule names', () => {
	// joshuafolkken/kit#9893: a line names its row id now; an old spaced name is listed by its id.
	it('lists a line named by the old spaced name under its row id', () => {
		const titled = { ...row(STATUS_ID), about: { ...row(STATUS_ID).about, title: 'Plain git' } }
		const [file] = role_rules.files_of(role_rules.tally([line(OLD_NAME)], [titled]), [titled])

		expect(file?.text).toContain(`- \`${STATUS_ID}\`: ${STATUS_ID} call → run ${STATUS_ID}`)
		expect(file?.text).not.toContain(`\`${OLD_NAME}\``)
	})

	// A line written before #9893 is named by its refusal's opening; the row's reason still opens so.
	it('lists a line named by the reason opening under its row id', () => {
		const reasoned = { ...row(SED_ID), reason: SED_REASON }
		const [file] = role_rules.files_of(role_rules.tally([line(SED_NAME)], [reasoned]), [reasoned])

		expect(file?.text).toContain(`- \`${SED_ID}\`: ${SED_ID} call → run ${SED_ID}`)
	})

	it('writes no file for a role whose rules rule:list does not name', () => {
		const rows = [row('batching')]
		const tallies = role_rules.tally([line('gone')], rows)

		expect(role_rules.files_of(tallies, rows)).toStrictEqual([])
	})
})

function by_brief_bytes(left: StopRule, right: StopRule): number {
	return Buffer.byteLength(right.about.brief) - Buffer.byteLength(left.about.brief)
}

describe('role_rules.files_of — the real rows', () => {
	// #9866: ten real rows, the longest briefs first, still fit the byte limit whole.
	it('fits the ten longest real briefs within the byte limit', () => {
		const rows = guard_rule_rows.rows().toSorted(by_brief_bytes).slice(0, TOP_COUNT)
		const tallies = role_rules.tally(
			rows.map((item) => line(item.id)),
			rows,
		)
		const [file] = role_rules.files_of(tallies, rows)
		const listed = file?.text.split('\n').filter((text) => text.startsWith('- `'))

		expect(listed).toHaveLength(TOP_COUNT)
		expect(Buffer.byteLength(file?.text ?? '')).toBeLessThanOrEqual(role_rules.BYTE_LIMIT)
	})
})

describe('role_rules.repeated_of', () => {
	it('sums repeats per rule across roles, the most first', () => {
		const tallies = role_rules.tally(
			[
				line('batching'),
				line('batching'),
				line('batching', { agent_type: 'producer' }),
				line('batching', { agent_type: 'producer' }),
				line('investigation'),
				line('investigation'),
				line('session scope'),
			],
			NO_ROWS,
		)

		expect(role_rules.repeated_of(tallies)).toStrictEqual([
			['batching', 2],
			['investigation', 1],
		])
	})
})
