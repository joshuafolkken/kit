import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { cost_transcript, type SessionFile } from '#scripts/cost-runtime/cost-transcript'
import { hook_demoted } from '#scripts/hooks/hook-demoted'
import { hook_ledger } from '#scripts/hooks/hook-ledger'
import { observation_ledger_home } from '#scripts/observations/observation-ledger-home'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { delivered_rules } from './delivered-rules'
import { rule_value_cli } from './rule-value-cli'
import { rule_value_fixture } from './rule-value-fixture'

// `rule:value --period` reads the hook ledger for the demote verdict. Under a test run the ledger has
// no directory (`hook-ledger.ts`), so the directory is spied onto a temporary one holding a day file.

const make_directory = temporary_directory()
const TEMPORARY_PREFIX = 'rule-value-cli-ledger-'
const MIN_REFUSALS = 10
const COMMAND = 'git push'
const DEMOTED_ID = 'file-body'
const UNMATCHED = 'session scope'
const MS_PER_MINUTE = 60_000

interface FakeFile {
	text: string
	owner: string
}

function iso_minutes_ago(minutes: number): string {
	return new Date(Date.now() - minutes * MS_PER_MINUTE).toISOString()
}

function message(type: string, block: Record<string, unknown>, at: string): string {
	return JSON.stringify({ type, timestamp: at, message: { content: [block] } })
}

function bash_call(id: string, is_error: boolean, at: string): Array<string> {
	const use = { type: 'tool_use', id, name: 'Bash', input: { command: COMMAND } }
	const result = { type: 'tool_result', tool_use_id: id, content: '', is_error }

	return [message('assistant', use, at), message('user', result, at)]
}

// A session where the refused `git push` then ran unchanged — the refusal the demotion rule counts.
function passing_session(root: string): string {
	const file = path.join(root, 'session.jsonl')
	const calls = [
		...bash_call('refused', true, iso_minutes_ago(3)),
		...bash_call('again', false, iso_minutes_ago(1)),
	]

	writeFileSync(file, calls.join('\n'))

	return file
}

function ledger_line(rule: string, session: string): string {
	const at = iso_minutes_ago(2)

	return JSON.stringify({
		at,
		hook: 'pretool-guard',
		rule,
		tool: 'Bash',
		role: '',
		session,
		command: COMMAND,
	})
}

// The name the ledger files `file-body`'s refusals under.
function demoted_name(): string {
	const rule = delivered_rules.MEASURED_RULES.find((row) => row.id === DEMOTED_ID)

	return hook_ledger.rule_of(rule?.reason ?? '')
}

// Ten passed refusals under `name` (`file-body`'s older ledger name by default), and one under a name
// no row files under.
function ledger_directory(name: string = demoted_name()): string {
	const root = make_directory(TEMPORARY_PREFIX)
	const directory = path.join(root, 'ledger')
	const session = passing_session(root)
	const lines = [
		...Array.from({ length: MIN_REFUSALS }, () => ledger_line(name, session)),
		ledger_line(UNMATCHED, ''),
	]
	const day = observation_ledger_home.ledger_date(new Date())

	mkdirSync(directory)
	writeFileSync(path.join(directory, `${day}.jsonl`), `${lines.join('\n')}\n`)

	return directory
}

// `rule:value --period 1` over one run from `cwd`, returning what it printed.
async function printed_period(cwd: string = make_directory(TEMPORARY_PREFIX)): Promise<string> {
	const run = { text: rule_value_fixture.session('ls'), owner: 'run1', modified_ms: Date.now() }
	const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

	vi.spyOn(cost_transcript, 'list_sessions_across').mockReturnValue([run as unknown as SessionFile])
	vi.spyOn(cost_transcript, 'owning_session_id').mockImplementation(
		(file) => (file as unknown as FakeFile).owner,
	)
	vi.spyOn(cost_transcript, 'read_optional').mockImplementation(
		(file) => (file as unknown as FakeFile).text,
	)

	expect(await rule_value_cli.run_rule_value(['--period', '1'], cwd)).toBe(0)

	return stdout.mock.calls.map((call) => String(call[0])).join('')
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('rule_value_cli.run_rule_value — --period reads the hook ledger', () => {
	// joshuafolkken/kit#9893: lines are named by the row id now; older lines by the prose opening.
	it.each([
		['the older prose name', demoted_name()],
		['the row id', DEMOTED_ID],
	])(
		'demotes the row the ledger shows mostly passing under %s, and lists the name no row files under',
		async (_label, name) => {
			vi.spyOn(hook_ledger, 'ledger_directory').mockReturnValue(ledger_directory(name))

			const output = await printed_period()
			const lines = output.split('\n')

			expect(lines.filter((line) => /^ {2}\S+ +demote\b/u.test(line))).toStrictEqual([
				expect.stringMatching(new RegExp(`^ {2}${DEMOTED_ID} +demote`, 'u')),
			])
			expect(lines).toContain(`ledger rules matching no measured rule: ${UNMATCHED}`)
		},
	)

	it('gives no demote verdict to a rule the demoted-rules file already demotes', async () => {
		const cwd = make_directory(TEMPORARY_PREFIX)
		const demoted_file = path.join(cwd, hook_demoted.DEMOTED_FILE)

		mkdirSync(path.dirname(demoted_file))
		writeFileSync(demoted_file, JSON.stringify({ rules: [demoted_name()] }))
		vi.spyOn(hook_ledger, 'ledger_directory').mockReturnValue(ledger_directory())

		const output = await printed_period(cwd)

		expect(output).toContain("demote over the hook ledger's last 1 day(s)")
		expect(output).not.toMatch(/^ {2}\S+ +demote\b/mu)
	})

	it('says no hook ledger could be read where there is none', async () => {
		expect(await printed_period()).toContain('demote unmeasured — no hook ledger to read')
	})
})
