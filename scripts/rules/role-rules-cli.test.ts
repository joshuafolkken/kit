import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { role_rules_cli, type RoleRulesContext } from './role-rules-cli'
import type { StopRule } from './stop-rule-rows'

const make_directory = temporary_directory('test')
const NOW = new Date('2026-12-17T12:00:00.000Z')
const LATER = new Date('2026-12-17T13:00:00.000Z')
const ROWS: ReadonlyArray<StopRule> = [
	{
		id: 'batching',
		about: { title: 'Batching', topic: 'delegation.md', fires: 'two calls', quiet: '' },
	},
]

function ledger_line(at: string, session: string): string {
	return JSON.stringify({
		at,
		hook: 'pretool-guard',
		rule: 'batching',
		tool: 'Bash',
		session,
		command: 'ls',
		role: 'worker',
		agent_type: '',
		agent_id: '',
	})
}

function checkout(): RoleRulesContext {
	const root = make_directory('role-rules-cli-')
	const ledger = path.join(root, 'ledger')
	const lines = [
		ledger_line('2026-12-16T10:00:00.000Z', 's1'),
		ledger_line('2026-12-16T10:01:00.000Z', 's1'),
		ledger_line('2026-12-17T11:00:00.000Z', 's2'),
	]

	mkdirSync(ledger, { recursive: true })
	writeFileSync(path.join(ledger, '2026-12-16.jsonl'), `${lines.slice(0, 2).join('\n')}\n`)
	writeFileSync(path.join(ledger, '2026-12-17.jsonl'), `${lines[2] ?? ''}\n`)

	return {
		now: NOW,
		ledger,
		state: path.join(root, 'state'),
		output: path.join(root, 'out'),
		rows: ROWS,
	}
}

function printed(): string {
	return vi
		.mocked(console.info)
		.mock.calls.map((call) => String(call[0]))
		.join('\n')
}

beforeEach(() => {
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('role_rules_cli.run', () => {
	it('counts the week before a first run, writes the role file and the baseline', async () => {
		const context = checkout()

		expect(await role_rules_cli.run([], context)).toBe(0)
		expect(printed()).toContain('listed first refusals 0 · same-agent repeats 1')
		expect(printed()).toContain('worker: first 2 · repeats 1')
		expect(printed()).toContain('  batching: 1')
		expect(readFileSync(path.join(context.output, 'worker.md'), 'utf8')).toContain('- `batching`')
		expect(readFileSync(path.join(context.state ?? '', 'baseline'), 'utf8')).toBe(
			`${NOW.toISOString()}\n`,
		)
	})

	it('counts nothing again on a second run and rewrites the same files', async () => {
		const context = checkout()

		await role_rules_cli.run([], context)
		const first = readFileSync(path.join(context.output, 'worker.md'), 'utf8')

		vi.mocked(console.info).mockClear()
		expect(await role_rules_cli.run([], { ...context, now: LATER })).toBe(0)
		expect(printed()).toContain('listed first refusals 0 · same-agent repeats 0')
		expect(readFileSync(path.join(context.output, 'worker.md'), 'utf8')).toBe(first)
	})

	it('reads a listed rule as a goal and removes the file of a role that no longer ranks', async () => {
		const context = checkout()

		mkdirSync(context.output, { recursive: true })
		writeFileSync(path.join(context.output, 'worker.md'), '- `batching`: old\n')
		writeFileSync(path.join(context.output, 'producer.md'), '- `gone`: old\n')

		await role_rules_cli.run([], context)

		expect(printed()).toContain('listed first refusals 2')
		expect(readdirSync(context.output)).toStrictEqual(['worker.md'])
	})

	it('refuses where the checkout has no ledger or state directory', async () => {
		expect(await role_rules_cli.run([], { ...checkout(), state: undefined })).toBe(1)
	})
})
