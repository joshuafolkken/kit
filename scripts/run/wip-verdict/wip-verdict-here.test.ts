import { verification_inputs } from '#scripts/gate/verification-inputs'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { wip_verdict_here } from './wip-verdict-here'

const TREE = 'a'.repeat(40)
const BRANCH = 'wip/x'
const LOW = 'bug-risks:low:scripts/a.ts:1'
const OPEN = 'neither fixed nor a false positive'

afterEach(() => {
	vi.restoreAllMocks()
})

describe('wip_verdict_here.read_identity', () => {
	it('names the committed tree, the inputs and the branch of a clean worktree', async () => {
		vi.spyOn(git_command, 'status').mockResolvedValue('')
		vi.spyOn(git_spawn, 'read').mockResolvedValue(TREE)
		vi.spyOn(verification_inputs, 'fingerprint').mockReturnValue('inputs')

		await expect(wip_verdict_here.read_identity(BRANCH)).resolves.toStrictEqual({
			identity: { tree: TREE, inputs: 'inputs', branch: BRANCH },
		})
		expect(git_spawn.read).toHaveBeenCalledWith(['rev-parse', 'HEAD^{tree}'])
	})

	it('ac-ed06e700: reads past the ledger lines the first carry left uncommitted', async () => {
		vi.spyOn(git_command, 'status').mockResolvedValue('?? .josh/observations/9283.md')
		vi.spyOn(git_spawn, 'read').mockResolvedValue(TREE)
		vi.spyOn(verification_inputs, 'fingerprint').mockReturnValue('inputs')

		await expect(wip_verdict_here.read_identity(BRANCH)).resolves.toHaveProperty('identity')
	})

	it('never takes HEAD for the tree of a worktree with uncommitted changes', async () => {
		vi.spyOn(git_command, 'status').mockResolvedValue('?? .josh/observations/9283.md\n?? new.ts')
		const read = vi.spyOn(git_spawn, 'read')

		await expect(wip_verdict_here.read_identity(BRANCH)).resolves.toStrictEqual({
			miss: 'the worktree has uncommitted changes',
		})
		expect(read).not.toHaveBeenCalled()
	})
})

describe('wip_verdict_here.open_finding', () => {
	it.each([{ specs: [] }, { specs: ['fixed bug-risks:high:scripts/a.ts:1'] }, { specs: [LOW] }])(
		'closes $specs',
		({ specs }) => {
			expect(wip_verdict_here.open_finding(specs)).toBeUndefined()
		},
	)

	it.each([
		{ spec: 'bug-risks:high:scripts/a.ts:1', reason: OPEN },
		{ spec: 'bug-risks:medium:scripts/a.ts:1', reason: OPEN },
		{ spec: 'nonsense', reason: 'not a finding spec' },
	])('refuses $spec', ({ spec, reason }) => {
		expect(wip_verdict_here.open_finding([LOW, spec])).toContain(reason)
	})
})
