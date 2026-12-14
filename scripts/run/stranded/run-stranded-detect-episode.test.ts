import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const make_directory = temporary_directory('suite')

// joshuafolkken/kit#9690: the strand marker is once per episode on the real stream — other events landing
// between two stops do not re-announce it, and a `child-launch` (a rebuilt or resumed run) does.

const git_directories_mock = vi.hoisted(() => vi.fn())

vi.mock('#scripts/git/git-command', () => ({
	git_command: { git_directories: git_directories_mock },
}))

const { run_event_stream_emit } = await import('#scripts/run/event/run-event-stream-emit')
const { run_event_stream } = await import('#scripts/run/event/run-event-stream')
const { run_stranded_detect } = await import('./run-stranded-detect')

const WORKTREE = '/repo/.git/worktrees/lane'
const TEXT = 'Run stranded — nobody is driving it'
const TEMPORARY = make_directory('josh-run-stranded-episode-')
const { CHILD_LAUNCH, MERGE } = run_event_stream.EVENT_KIND
const { emit_stranded } = run_stranded_detect.ports_with(() => false)

beforeEach(() => {
	git_directories_mock.mockReset()
	git_directories_mock.mockResolvedValue([WORKTREE, path.join(TEMPORARY, randomUUID())])
})

describe('run_stranded_detect — the strand marker once per episode', () => {
	it('refuses a second strand however many other events landed between', async () => {
		expect(await emit_stranded(TEXT)).toBe(true)
		await run_event_stream_emit.emit(MERGE, '#7 merged')
		await run_event_stream_emit.emit(MERGE, '#8 merged')

		expect(await emit_stranded(TEXT)).toBe(false)
	})

	it('announces again once a child-launch has reset the episode', async () => {
		await emit_stranded(TEXT)
		await run_event_stream_emit.emit(CHILD_LAUNCH, '#9 dispatched')

		expect(await emit_stranded(TEXT)).toBe(true)
	})
})
