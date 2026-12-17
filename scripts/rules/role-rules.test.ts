import type { LedgerLine } from '#scripts/hooks/hook-ledger-read'
import { describe, expect, it } from 'vitest'
import { role_rules } from './role-rules'
import type { StopRule } from './stop-rule-rows'

const LONG_FIRES = 'x'.repeat(400)
const UNKNOWN_RULE = 'unknown rule'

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

function row(id: string, fires = 'it fires'): StopRule {
	return { id, about: { title: id, topic: `topic of ${id}`, fires, quiet: '' } }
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

		expect(role_rules.tally(lines)).toStrictEqual([
			{ key: 'worker', rule: 'batching', first: 2, repeat: 1 },
			{ key: 'worker', rule: 'investigation', first: 1, repeat: 0 },
		])
	})

	it('drops a line no role can be read off', () => {
		expect(role_rules.tally([line('a', { agent_type: undefined, role: '' })])).toStrictEqual([])
	})

	it('drops a demoted notice, as it is no refusal', () => {
		expect(role_rules.tally([line('a', { is_notice: true })])).toStrictEqual([])
	})
})

describe('role_rules.goals_of', () => {
	it('sums first refusals on listed rules and every repeat', () => {
		const tallies = role_rules.tally([line('batching'), line('batching'), line('investigation')])
		const listed = new Map([['worker', ['batching']]])

		expect(role_rules.goals_of(tallies, listed)).toStrictEqual({ listed_first: 1, repeat: 1 })
	})
})

describe('role_rules.files_of', () => {
	it('writes one file per role from the rows rule:list names, ranked by first refusals', () => {
		const tallies = role_rules.tally([
			line('investigation'),
			line('batching'),
			line('batching', { session: 's2' }),
			line(UNKNOWN_RULE),
		])
		const [file] = role_rules.files_of(tallies, [row('batching'), row('investigation')])

		expect(file?.key).toBe('worker')
		expect(file?.text).toContain('- `batching`: it fires → topic of batching\n- `investigation`')
		expect(file?.text).not.toContain(UNKNOWN_RULE)
	})

	it('drops lines from the bottom to fit the byte limit, and gives the same text again', () => {
		const rules = Array.from({ length: 12 }, (_, index) => `rule ${String(index)}`)
		const tallies = role_rules.tally(rules.map((rule) => line(rule)))
		const rows = rules.map((rule) => row(rule.replace(' ', '-'), LONG_FIRES))
		const [file] = role_rules.files_of(tallies, rows)

		expect(Buffer.byteLength(file?.text ?? '')).toBeLessThanOrEqual(role_rules.BYTE_LIMIT)
		expect(file?.text).toContain('`rule 0`')
		expect(role_rules.files_of(tallies, rows)).toStrictEqual([file])
	})

	// joshuafolkken/kit#9893: a line names its row id now, not its spaced id or title.
	it('matches a line named by its row id', () => {
		const id = 'direct-git-status'
		const titled = { ...row(id), about: { ...row(id).about, title: 'Plain git status' } }
		const [file] = role_rules.files_of(role_rules.tally([line(id)]), [titled])

		expect(file?.text).toContain(`- \`${id}\`: it fires → topic of ${id}`)
	})

	it('writes no file for a role whose rules rule:list does not name', () => {
		const tallies = role_rules.tally([line('gone')])

		expect(role_rules.files_of(tallies, [row('batching')])).toStrictEqual([])
	})
})

describe('role_rules.repeated_of', () => {
	it('sums repeats per rule across roles, the most first', () => {
		const tallies = role_rules.tally([
			line('batching'),
			line('batching'),
			line('batching', { agent_type: 'producer' }),
			line('batching', { agent_type: 'producer' }),
			line('investigation'),
			line('investigation'),
			line('session scope'),
		])

		expect(role_rules.repeated_of(tallies)).toStrictEqual([
			['batching', 2],
			['investigation', 1],
		])
	})
})
