import { beforeEach, describe, expect, it, vi } from 'vitest'
import { git_stash } from './git-stash'
import { stash_drop_cli } from './stash-drop-cli'

const MESSAGE = '9844: uncommitted work at withdraw'
const HASH = 'ddc73bddd49e61e0dc9f9d69445131f763899db1'
const TARGET = { selector: HASH, subject: `On 9844-lane: ${MESSAGE}` }
const TOP = { selector: '82da966769c2ff552102f8f800c9b134b520d9aa', subject: 'On main: other' }
const LANE_DIR = '/lanes/9844'
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const GIT_FAILURE = 'git failed'

function verdict(): string {
	return String(vi.mocked(console.info).mock.calls.at(-1)?.[0])
}

function detail(): string {
	return String(vi.mocked(console.error).mock.calls.at(-1)?.[0])
}

beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
	vi.spyOn(git_stash, 'list_by_hash').mockResolvedValue([])
	vi.spyOn(git_stash, 'drop_by_hash').mockResolvedValue(true)
})

describe('josh stash:drop targeting', () => {
	it('drops only the matching stash by its hash even when another is on top', async () => {
		vi.mocked(git_stash.list_by_hash).mockResolvedValue([TOP, TARGET])

		const code = await stash_drop_cli.run([MESSAGE])

		expect(vi.mocked(git_stash.drop_by_hash)).toHaveBeenCalledTimes(1)
		expect(vi.mocked(git_stash.drop_by_hash)).toHaveBeenCalledWith(HASH, undefined)
		expect(verdict()).toBe(stash_drop_cli.DROPPED_VERDICT)
		expect(code).toBe(SUCCESS_EXIT_CODE)
	})

	it('prints the dropped hash with the line that restores it', async () => {
		vi.mocked(git_stash.list_by_hash).mockResolvedValue([TARGET])

		await stash_drop_cli.run([MESSAGE])

		expect(detail()).toContain(`git stash store -m '${MESSAGE}' ${HASH}`)
	})

	it('single-quotes a message the shell would otherwise expand', async () => {
		const message = "it's $HOME"

		vi.mocked(git_stash.list_by_hash).mockResolvedValue([
			{ selector: HASH, subject: `On main: ${message}` },
		])

		await stash_drop_cli.run([message])

		expect(detail()).toContain(String.raw`git stash store -m 'it'\''s $HOME' ${HASH}`)
	})

	it('reads the stack in the work tree named by --dir', async () => {
		vi.mocked(git_stash.list_by_hash).mockResolvedValue([TARGET])

		await stash_drop_cli.run([MESSAGE, '--dir', LANE_DIR])

		expect(vi.mocked(git_stash.list_by_hash)).toHaveBeenCalledWith(LANE_DIR)
		expect(vi.mocked(git_stash.drop_by_hash)).toHaveBeenCalledWith(HASH, LANE_DIR)
	})
})

describe('josh stash:drop refusals', () => {
	it('refuses and drops nothing when no stash matches', async () => {
		vi.mocked(git_stash.list_by_hash).mockResolvedValue([TOP])

		const code = await stash_drop_cli.run([MESSAGE])

		expect(vi.mocked(git_stash.drop_by_hash)).not.toHaveBeenCalled()
		expect(verdict()).toBe(stash_drop_cli.NO_MATCH_VERDICT)
		expect(code).toBe(FAILURE_EXIT_CODE)
	})

	it('refuses and names each hash when more than one stash matches', async () => {
		const duplicate = { selector: TOP.selector, subject: MESSAGE }

		vi.mocked(git_stash.list_by_hash).mockResolvedValue([TARGET, duplicate])

		const code = await stash_drop_cli.run([MESSAGE])

		expect(vi.mocked(git_stash.drop_by_hash)).not.toHaveBeenCalled()
		expect(verdict()).toBe(stash_drop_cli.AMBIGUOUS_VERDICT)
		expect(detail()).toContain(HASH)
		expect(code).toBe(FAILURE_EXIT_CODE)
	})

	it('answers no-match when the entry left the stack before the drop', async () => {
		vi.mocked(git_stash.list_by_hash).mockResolvedValue([TARGET])
		vi.mocked(git_stash.drop_by_hash).mockResolvedValue(false)

		const code = await stash_drop_cli.run([MESSAGE])

		expect(verdict()).toBe(stash_drop_cli.NO_MATCH_VERDICT)
		expect(code).toBe(FAILURE_EXIT_CODE)
	})

	it('refuses a call with no message', async () => {
		const code = await stash_drop_cli.run([])

		expect(vi.mocked(git_stash.drop_by_hash)).not.toHaveBeenCalled()
		expect(code).toBe(FAILURE_EXIT_CODE)
	})
})

describe('josh stash:drop failures', () => {
	it('reports a git failure at exit 1', async () => {
		vi.mocked(git_stash.list_by_hash).mockRejectedValue(new Error(GIT_FAILURE))

		const code = await stash_drop_cli.run([MESSAGE])

		expect(detail()).toBe(GIT_FAILURE)
		expect(code).toBe(FAILURE_EXIT_CODE)
	})
})
