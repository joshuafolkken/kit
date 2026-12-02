import { describe, expect, it, vi } from 'vitest'
import { run_handoff_held_wip, type HeldPorts } from './run-handoff-held-wip'

// joshuafolkken/kit#9304: a `new` hand-off carries the session's unlanded wip branches with their takers.

const KEY = 'JOSH_HANDOFF_HELD_WIP'
const NEW_LINE = 'kickoff new'

function ports(landed: ReadonlyArray<string> = []): HeldPorts {
	return {
		list_branches: async () => [
			{ branch: 'wip/a', sha: 'a1' },
			{ branch: 'wip/b', sha: 'b1' },
			{ branch: 'wip/c', sha: 'c1' },
		],
		is_landed: async (sha) => landed.includes(sha),
		taker_of: async (branch) => (branch === 'wip/a' ? '9216' : undefined),
	}
}

describe('run_handoff_held_wip.environment_of', () => {
	it('hands down every unlanded branch with its taker on a new line', async () => {
		const result = await run_handoff_held_wip.environment_of({ line: NEW_LINE }, ports())

		expect(result).toStrictEqual({ [KEY]: 'wip/a#9216 wip/b wip/c' })
	})

	it('leaves out landed branches and the one --wip names', async () => {
		const handoff = { line: NEW_LINE, wip: 'wip/b' }
		const result = await run_handoff_held_wip.environment_of(handoff, ports(['c1']))

		expect(result).toStrictEqual({ [KEY]: 'wip/a#9216' })
	})

	it('hands down nothing once every branch has landed', async () => {
		const result = await run_handoff_held_wip.environment_of(
			{ line: NEW_LINE },
			ports(['a1', 'b1', 'c1']),
		)

		expect(result).toStrictEqual({})
	})

	it('reads no branches on a line naming an Issue', async () => {
		const fake = { ...ports(), list_branches: vi.fn(ports().list_branches) }
		const result = await run_handoff_held_wip.environment_of({ line: 'fullrun #42' }, fake)

		expect(result).toStrictEqual({})
		expect(fake.list_branches).not.toHaveBeenCalled()
	})
})
