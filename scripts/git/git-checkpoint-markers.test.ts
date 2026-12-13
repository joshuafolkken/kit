import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./git-spawn', () => ({ git_spawn: { read: vi.fn() } }))

const { git_checkpoint_markers } = await import('./git-checkpoint-markers')
const { git_spawn } = await import('./git-spawn')

const NO_MATCH = Object.assign(new Error('no match'), { exitCode: 1 })

// `staged` is what `git diff --cached --name-only` prints; `grep` is the `git grep -l` answer, an
// error when it exits non-zero.
function arrange(staged: string, grep: Error | string): void {
	vi.mocked(git_spawn.read).mockImplementation(async (arguments_) => {
		if (!arguments_.includes('grep')) return staged
		if (grep instanceof Error) throw grep

		return grep
	})
}

afterEach(() => {
	vi.clearAllMocks()
})

describe('git_checkpoint_markers.refuse_unresolved', () => {
	it('passes when no indexed file holds a marker line', async () => {
		arrange('a.ts\nb.ts', NO_MATCH)

		await expect(git_checkpoint_markers.refuse_unresolved()).resolves.toBeUndefined()
	})

	it('refuses, naming only the marked files this commit carries', async () => {
		arrange('a.ts\nb.ts\nc.ts', 'a.ts\nc.ts\nold.md')

		await expect(git_checkpoint_markers.refuse_unresolved()).rejects.toThrow(
			'conflict markers remain in a.ts, c.ts; nothing was committed',
		)
	})

	it('passes a marked file this commit does not carry', async () => {
		arrange('', 'old.md')

		await expect(git_checkpoint_markers.refuse_unresolved()).resolves.toBeUndefined()
	})

	it('reads only the marker lines git writes, from the index, skipping binaries', async () => {
		arrange('', NO_MATCH)

		await git_checkpoint_markers.refuse_unresolved()

		expect(git_spawn.read).toHaveBeenCalledWith(
			expect.arrayContaining(['grep', '--cached', '-I', '-E', '^(<{7}|>{7})( |$)']),
		)
	})

	it('reads a lone `=======` line, a Markdown heading underline, as no marker', async () => {
		arrange('', NO_MATCH)

		await git_checkpoint_markers.refuse_unresolved()

		const pattern = new RegExp(vi.mocked(git_spawn.read).mock.calls[1]?.[0].at(-1) ?? '', 'u')

		expect(pattern.test('=======')).toBe(false)
		expect(['<<<<<<< HEAD', '>>>>>>> wip/theme'].every((line) => pattern.test(line))).toBe(true)
	})

	it('raises a grep that never ran rather than reading it as no marker', async () => {
		arrange('a.ts', Object.assign(new Error('bad'), { exitCode: 128 }))

		await expect(git_checkpoint_markers.refuse_unresolved()).rejects.toThrow('bad')
	})
})
