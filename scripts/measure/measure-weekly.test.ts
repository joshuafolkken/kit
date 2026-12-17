import type { LedgerLine } from '#scripts/hooks/hook-ledger-read'
import { describe, expect, it } from 'vitest'
import { measure_weekly, type DatedBody, type WeeklyReport } from './measure-weekly'

// joshuafolkken/kit#9568: the standing weekly measurement comment's pure half.

const NOW = new Date('2026-12-08T06:00:00Z')
const RECENT = '2026-12-01T00:00:00Z'
const OLD = '2026-11-01T00:00:00Z'
const DECREASE_LINE = '- 見込み: `file-edits` 減る file-body の拒否が減る (#9541)'
const ZERO_LINE = '- 見込み: `shell-bodies` 0 (#9545)'

function comment(body: string, created_at: string = RECENT): DatedBody {
	return { body, created_at }
}

function ledger_line(rule: string): LedgerLine {
	return {
		at: RECENT,
		hook: 'guard',
		rule,
		tool: 'Bash',
		session: '',
		command: 'ls',
		role: '',
		agent_id: '',
		is_notice: false,
	}
}

function report(overrides: Partial<WeeklyReport>): WeeklyReport {
	return {
		date: '2026-12-08',
		counts: {},
		previous: undefined,
		prospects: [],
		rule_value: 'value\n',
		...overrides,
	}
}

function prospects(...lines: Array<string>): WeeklyReport['prospects'] {
	return measure_weekly.prospects_of([comment(lines.join('\n'))], NOW)
}

describe('measure_weekly.prospects_of', () => {
	it('reads both expectations from a comment, ignoring other lines', () => {
		const read = prospects('intro', DECREASE_LINE, ZERO_LINE, '- 見込み: no rule')

		expect(read).toStrictEqual([
			{ line: DECREASE_LINE, rule: 'file-edits', expectation: 'decrease' },
			{ line: ZERO_LINE, rule: 'shell-bodies', expectation: 'zero' },
		])
	})

	it('leaves a comment older than the window behind', () => {
		expect(measure_weekly.prospects_of([comment(DECREASE_LINE, OLD)], NOW)).toStrictEqual([])
	})

	it('reads a line posted twice once', () => {
		const read = measure_weekly.prospects_of([comment(ZERO_LINE), comment(ZERO_LINE)], NOW)

		expect(read).toHaveLength(1)
	})

	it('reads no prospect back from a weekly comment that echoes an unmet one', () => {
		const zero = prospects(ZERO_LINE)
		const weekly = measure_weekly.comment_of(
			report({ counts: { 'shell-bodies': 3 }, prospects: zero }),
		)
		const read = measure_weekly.prospects_of([comment(ZERO_LINE), comment(weekly)], NOW)

		expect(weekly).toContain(`${ZERO_LINE} → 今週 3`)
		expect(read).toStrictEqual(zero)
	})
})

describe('measure_weekly.previous_counts', () => {
	it('is undefined before the first weekly comment', () => {
		expect(measure_weekly.previous_counts([comment(DECREASE_LINE)])).toBeUndefined()
	})

	it('reads the latest recorded counts', () => {
		const first = measure_weekly.comment_of(report({ counts: { a: 1 } }))
		const second = measure_weekly.comment_of(report({ counts: { a: 2 } }))

		expect(measure_weekly.previous_counts([comment(first), comment(second)])).toStrictEqual({
			a: 2,
		})
	})
})

describe('measure_weekly.counts_of', () => {
	it('counts refusals per rule', () => {
		const lines = [ledger_line('a'), ledger_line('a'), ledger_line('b')]

		expect(measure_weekly.counts_of(lines)).toStrictEqual({ a: 2, b: 1 })
	})

	it('leaves a demoted notice out, as it is no refusal', () => {
		const lines = [ledger_line('a'), { ...ledger_line('a'), is_notice: true }]

		expect(measure_weekly.counts_of(lines)).toStrictEqual({ a: 1 })
	})
})

describe('measure_weekly.comment_of — the unmet section', () => {
	it('lists a zero prospect with any refusal', () => {
		const text = measure_weekly.comment_of(
			report({ counts: { 'shell-bodies': 1 }, prospects: prospects(ZERO_LINE) }),
		)

		expect(text).toContain(`${ZERO_LINE} → 今週 1（前週 —）`)
	})

	it('lists a decrease prospect that did not go down', () => {
		const text = measure_weekly.comment_of(
			report({
				counts: { 'file-edits': 3 },
				previous: { 'file-edits': 3 },
				prospects: prospects(DECREASE_LINE),
			}),
		)

		expect(text).toContain(`${DECREASE_LINE} → 今週 3（前週 3）`)
	})

	it('says none for a decrease without a previous week, a decrease that went down, or zero', () => {
		const cases = [
			report({ counts: { 'file-edits': 3 }, prospects: prospects(DECREASE_LINE) }),
			report({
				counts: { 'file-edits': 1 },
				previous: { 'file-edits': 3 },
				prospects: prospects(DECREASE_LINE),
			}),
			report({ prospects: prospects(ZERO_LINE) }),
		]

		for (const item of cases) expect(measure_weekly.comment_of(item)).toContain('規則\n\nなし\n')
	})
})

describe('measure_weekly.comment_of — the comparison table', () => {
	it('rows every rule either week, most refusals first, with the change', () => {
		const text = measure_weekly.comment_of(
			report({ counts: { a: 1, 'b|c': 4 }, previous: { a: 3, gone: 2 } }),
		)

		expect(text).toContain(
			[
				'| 規則 | 前週 | 今週 | 差 |',
				'| --- | --- | --- | --- |',
				String.raw`| b\|c | — | 4 | — |`,
				'| a | 3 | 1 | -2 |',
				'| gone | 2 | 0 | -2 |',
			].join('\n'),
		)
		expect(text).toContain('<!-- josh:measure-weekly {"a":1,"b|c":4} -->')
	})
})
