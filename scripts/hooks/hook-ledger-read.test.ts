import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { error_text } from '#scripts/lib/error-message'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it, vi } from 'vitest'
import { hook_ledger_read, type LedgerLine } from './hook-ledger-read'

// joshuafolkken/kit#6664: the period's day files are read, lines older than its start are cut, and the
// rest grouped by hook and rule, the most refusals first.

const make_directory = temporary_directory('suite')
const PREFIX = 'hook-ledger-read-test-'
const PRETOOL = 'pretool:guard'
const NOW = new Date('2026-11-09T12:00:00.000Z')
const TODAY = '2026-11-09T10:00:00.000Z'

function entry(at: string, rule: string, hook = PRETOOL): LedgerLine {
	return {
		at,
		hook,
		rule,
		tool: 'Bash',
		session: '',
		command: 'ls',
		role: '',
		agent_id: '',
		is_notice: false,
	}
}

function notice(rule: string): LedgerLine {
	return { ...entry(TODAY, rule), is_notice: true }
}

function line(at: string, rule: string): string {
	return JSON.stringify(entry(at, rule))
}

function ledger(files: Readonly<Record<string, ReadonlyArray<string>>>): string {
	const directory = path.join(make_directory(PREFIX), 'ledger')

	mkdirSync(directory, { recursive: true })

	for (const [day, lines] of Object.entries(files)) {
		writeFileSync(path.join(directory, `${day}.jsonl`), `${lines.join('\n')}\n`)
	}

	return directory
}

describe('hook_ledger_read.read_lines', () => {
	it('reads the lines inside the period and cuts the older ones', async () => {
		const directory = ledger({
			'2026-11-01': [line('2026-11-01T12:00:00.000Z', 'old')],
			'2026-11-02': [
				line('2026-11-02T11:00:00.000Z', 'cut'),
				line('2026-11-02T13:00:00.000Z', 'in'),
			],
			'2026-11-09': [line(TODAY, 'today'), 'not json'],
		})
		const lines = await hook_ledger_read.read_lines(directory, 7, NOW)

		expect(lines.map((read) => read.rule)).toStrictEqual(['in', 'today'])
	})

	it('skips a Stop row with no session and no call, which an older ledger wrote', async () => {
		const empty = JSON.stringify({ ...entry(TODAY, 'held'), tool: 'Stop', command: '' })
		const stop = JSON.stringify({ ...entry(TODAY, 'kept'), tool: 'Stop', session: 'a.jsonl' })
		const directory = ledger({ '2026-11-09': [empty, stop] })
		const lines = await hook_ledger_read.read_lines(directory, 1, NOW)

		expect(lines.map((read) => read.rule)).toStrictEqual(['kept'])
	})

	it('reads a missing ledger as no lines', async () => {
		const directory = path.join(make_directory(PREFIX), 'none')

		await expect(hook_ledger_read.read_lines(directory, 1, NOW)).resolves.toStrictEqual([])
	})
})

// joshuafolkken/kit#9871: the subagent fields are read back, and a line at `now` belongs to the next run.
describe('hook_ledger_read.read_lines — agent fields and the end bound', () => {
	it('reads the subagent fields, and a line written before them as no agent type', async () => {
		const subagent = JSON.stringify({
			...entry(TODAY, 'sub'),
			agent_type: 'reviewer',
			agent_id: 'a1',
		})
		const old = JSON.stringify({
			at: TODAY,
			hook: PRETOOL,
			rule: 'old',
			tool: 'Bash',
			session: '',
			command: 'ls',
		})
		const directory = ledger({ '2026-11-09': [subagent, old] })
		const [read_subagent, read_old] = await hook_ledger_read.read_lines(directory, 1, NOW)

		expect(read_subagent).toMatchObject({ agent_type: 'reviewer', agent_id: 'a1' })
		expect(read_old).toMatchObject({ role: '', agent_id: '', is_notice: false })
		expect(read_old?.agent_type).toBeUndefined()
	})

	it('cuts a line written at exactly now', async () => {
		const directory = ledger({
			'2026-11-09': [line(TODAY, 'in'), line(NOW.toISOString(), 'at-now')],
		})
		const lines = await hook_ledger_read.read_lines(directory, 1, NOW)

		expect(lines.map((read) => read.rule)).toStrictEqual(['in'])
	})
})

describe('hook_ledger_read.read_lines — an unreadable day', () => {
	it('reads as no lines and records the failure once', async () => {
		const directory = ledger({ '2026-11-09': [] })
		const day_file = path.join(directory, '2026-11-09.jsonl')
		const trace = vi.spyOn(error_text, 'trace_swallowed').mockReturnValue(undefined)

		rmSync(day_file)
		mkdirSync(day_file)

		await expect(hook_ledger_read.read_lines(directory, 1, NOW)).resolves.toStrictEqual([])
		expect(trace).toHaveBeenCalledOnce()
	})
})

describe('hook_ledger_read.group', () => {
	it('groups by hook and rule, the most refusals first', () => {
		const stop = 'stop:guard'
		const lines = [entry(TODAY, 'a'), entry(TODAY, 'b'), entry(TODAY, 'b'), entry(TODAY, 'b', stop)]
		const groups = hook_ledger_read.group(lines)

		expect(groups.map((group) => [group.hook, group.rule, group.lines.length])).toStrictEqual([
			[PRETOOL, 'b', 2],
			[PRETOOL, 'a', 1],
			[stop, 'b', 1],
		])
	})

	it('counts notices apart from refusals, ranking equal refusals by their notices', () => {
		const lines = [entry(TODAY, 'a'), notice('a'), entry(TODAY, 'b'), notice('b'), notice('b')]
		const groups = hook_ledger_read.group(lines)

		expect(groups.map((group) => [group.rule, group.lines.length, group.notices])).toStrictEqual([
			['b', 1, 2],
			['a', 1, 1],
		])
		expect(groups.flatMap((group) => group.lines).every((read) => !read.is_notice)).toBe(true)
	})

	it('groups lines an older ledger named by two scope wordings as one session scope', async () => {
		const directory = ledger({
			'2026-11-09': [
				line(TODAY, 'Session scope: consultation and operations only; …'),
				line(TODAY, 'Session scope: consultation, filing and'),
			],
		})
		const groups = hook_ledger_read.group(await hook_ledger_read.read_lines(directory, 1, NOW))

		expect(groups.map((group) => [group.rule, group.lines.length])).toStrictEqual([
			['session scope', 2],
		])
	})
})
