import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_diagnostics } from '#scripts/agent/agent-diagnostics'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_handoff_cli, type HandoffPorts } from './run-handoff-cli'
import { run_handoff_cli_fixture } from './run-handoff-cli-fixture'

// joshuafolkken/kit#9148: `run:handoff --wip <name>` puts the adopt row where the line's Issue gets it.

const make_directory = temporary_directory('suite')
const BRIEF_FILE = path.join(make_directory('josh-run-handoff-wip-'), 'brief.md')
const BRIEF_FLAG = '--brief-file'
const WIP_FLAG = '--wip'
const SHA = 'abc1234def'
const HELD_REFUSED = 'held refused'
const { fake } = run_handoff_cli_fixture

writeFileSync(BRIEF_FILE, 'Agreed brief')

beforeEach(() => {
	vi.spyOn(agent_diagnostics, 'check').mockReturnValue({ kind: 'ready' })
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_handoff_cli.run --wip', () => {
	it('hands a new child the resolved row for its filing to write', async () => {
		const { ports, requests } = fake({ resolve_commit: async () => SHA })
		const argv = ['fullrun', 'new', BRIEF_FLAG, BRIEF_FILE, WIP_FLAG, 'x']

		expect(await run_handoff_cli.run(argv, ports)).toBe(0)
		expect(requests[0]?.env).toMatchObject({ JOSH_HANDOFF_WIP: `wip/x@${SHA}` })
	})

	it('writes the row into the named Issue before the child starts', async () => {
		const write_adopt_row = vi.fn(async () => undefined)
		const { ports, requests } = fake({ resolve_commit: async () => SHA, write_adopt_row })
		const argv = ['fullrun', '12', BRIEF_FLAG, BRIEF_FILE, WIP_FLAG, 'x']

		expect(await run_handoff_cli.run(argv, ports)).toBe(0)
		expect(write_adopt_row).toHaveBeenCalledWith('12', { branch: 'wip/x', sha: SHA })
		expect(requests[0]?.env).not.toHaveProperty('JOSH_HANDOFF_WIP')
	})

	it('starts no child when the named Issue cannot take the row', async () => {
		const { ports, requests, lines } = fake({
			resolve_commit: async () => SHA,
			write_adopt_row: async () => 'the body names another row',
		})
		const argv = ['fullrun', '12', BRIEF_FLAG, BRIEF_FILE, WIP_FLAG, 'x']

		expect(await run_handoff_cli.run(argv, ports)).toBe(1)
		expect(requests).toHaveLength(0)
		expect(lines.join('\n')).toContain('--wip: the body names another row')
	})

	it('names --wip in the usage it prints with a refusal', async () => {
		const { ports, lines } = fake()

		expect(await run_handoff_cli.run(['fullrun', 'new', WIP_FLAG], ports)).toBe(1)
		expect(lines.join('\n')).toContain('[--wip <name>]')
	})
})

// joshuafolkken/kit#9304: `--held`'s wip branches reach a `new` child beside `--wip`'s row.
describe('run_handoff_cli.run with held wip branches', () => {
	it('hands a new child the held branches beside the row', async () => {
		const held = { JOSH_HANDOFF_HELD_WIP: 'wip/a#9216' }
		const held_wip = vi.fn<HandoffPorts['held_wip']>(async () => ({ environment: held }))
		const { ports, requests } = fake({ resolve_commit: async () => SHA, held_wip })
		const argv = ['fullrun', 'new', BRIEF_FLAG, BRIEF_FILE, WIP_FLAG, 'x', '--held', 'a']

		expect(await run_handoff_cli.run(argv, ports)).toBe(0)
		expect(requests[0]?.env).toMatchObject({ ...held, JOSH_HANDOFF_WIP: `wip/x@${SHA}` })
		expect(held_wip.mock.calls[0]?.[0]).toMatchObject({ held: ['wip/a'] })
	})

	it('launches no child when --held is refused', async () => {
		const held_wip = vi.fn(async () => ({ problem: HELD_REFUSED }))
		const { ports, requests, lines } = fake({ held_wip })
		const argv = ['fullrun', '#42', BRIEF_FLAG, BRIEF_FILE, '--held', 'a']

		expect(await run_handoff_cli.run(argv, ports)).toBe(1)
		expect(requests).toHaveLength(0)
		expect(lines.join('\n')).toContain(HELD_REFUSED)
	})
})

// A landing brief filed without `--wip` lacks the adopt row, so the lane adopts nothing.
const NAMING_FILE = path.join(path.dirname(BRIEF_FILE), 'naming.md')
const FENCED_FILE = path.join(path.dirname(BRIEF_FILE), 'fenced.md')
const UNFLAGGED = 'the brief names wip/land-me, not landed, without --wip or --held'

writeFileSync(NAMING_FILE, 'Land wip/land-me into main.')
writeFileSync(FENCED_FILE, ['Land it.', '```', 'git log wip/land-me', '```'].join('\n'))

describe('run_handoff_cli.run with a brief naming a wip branch', () => {
	it('refuses a new line naming an unlanded branch without --wip or --held', async () => {
		const { ports, requests, lines } = fake({ resolve_commit: async () => SHA })

		expect(await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, NAMING_FILE], ports)).toBe(1)
		expect(requests).toHaveLength(0)
		expect(lines.join('\n')).toContain(UNFLAGGED)
		expect(lines.join('\n')).toContain('`--wip land-me`')
		expect(lines.join('\n')).toContain('`--held land-me`')
	})

	it.each([
		['with --wip', ['kickoff', 'new', BRIEF_FLAG, NAMING_FILE, WIP_FLAG, 'land-me']],
		['with --held', ['kickoff', 'new', BRIEF_FLAG, NAMING_FILE, '--held', 'land-me']],
		['when fenced', ['kickoff', 'new', BRIEF_FLAG, FENCED_FILE]],
		['on a line naming an Issue', ['fullrun', '#42', BRIEF_FLAG, NAMING_FILE]],
	])('starts the child %s', async (_case, argv) => {
		const { ports, requests } = fake({ resolve_commit: async () => SHA })

		expect(await run_handoff_cli.run(argv, ports)).toBe(0)
		expect(requests).toHaveLength(1)
	})

	it('starts the child when the named branch has landed', async () => {
		const { ports, requests } = fake({
			resolve_commit: async () => SHA,
			is_landed: async () => true,
		})

		expect(await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, NAMING_FILE], ports)).toBe(0)
		expect(requests).toHaveLength(1)
	})

	it('starts the child when the named branch resolves to no commit', async () => {
		const { ports, requests } = fake({ resolve_commit: async () => undefined })

		expect(await run_handoff_cli.run(['kickoff', 'new', BRIEF_FLAG, NAMING_FILE], ports)).toBe(0)
		expect(requests).toHaveLength(1)
	})
})
