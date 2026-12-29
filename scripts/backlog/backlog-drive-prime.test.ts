import { git_stash } from '#scripts/git/stash/git-stash'
import { josh_command } from '#scripts/josh/josh-run'
import { latest_stamp } from '#scripts/version/latest-stamp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backlog_drive_prime } from './backlog-drive-prime'

const FAILED_CODE = 3
const ERROR_TEXT = 'spawn failed'
const OWNER = '4242'

function mock_tree(options: { is_dirty: boolean; is_attempted: boolean }): {
	write: ReturnType<typeof vi.fn>
} {
	const write = vi.fn()

	vi.spyOn(git_stash, 'has_stashable_changes').mockResolvedValue(options.is_dirty)
	vi.spyOn(latest_stamp, 'read_stamp').mockReturnValue(
		options.is_attempted ? { ran_at: new Date().toISOString() } : undefined,
	)
	vi.spyOn(latest_stamp, 'write_stamp').mockImplementation(write)

	return { write }
}

describe('backlog_drive_prime.run', () => {
	beforeEach(() => {
		mock_tree({ is_dirty: false, is_attempted: false })
	})

	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('runs run:prime and says nothing when it succeeds', async () => {
		const josh_run = vi.spyOn(josh_command, 'josh_run').mockResolvedValue({ code: 0, out: '' })
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		await backlog_drive_prime.run(OWNER)

		expect(josh_run.mock.calls[0]?.[0]).toStrictEqual(['run:prime'])
		expect(error).not.toHaveBeenCalled()
	})

	it('names the failure and its exit code, then returns so the drive continues', async () => {
		vi.spyOn(josh_command, 'josh_run').mockResolvedValue({ code: FAILED_CODE, out: '' })
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		await backlog_drive_prime.run(OWNER)

		expect(error).toHaveBeenCalledWith(expect.stringContaining('run:prime` failed (exit 3)'))
	})

	it('names a thrown failure and returns', async () => {
		vi.spyOn(josh_command, 'josh_run').mockRejectedValue(new Error(ERROR_TEXT))
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		await backlog_drive_prime.run(OWNER)

		expect(error).toHaveBeenCalledWith(expect.stringContaining(ERROR_TEXT))
	})

	it('writes the attempt marker even when the prime fails', async () => {
		vi.restoreAllMocks()
		const { write } = mock_tree({ is_dirty: false, is_attempted: false })

		vi.spyOn(josh_command, 'josh_run').mockResolvedValue({ code: FAILED_CODE, out: '' })
		vi.spyOn(console, 'error').mockImplementation(vi.fn())

		await backlog_drive_prime.run(OWNER)

		expect(write).toHaveBeenCalledOnce()
	})
})

describe('backlog_drive_prime.run — preconditions', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('skips with one stderr line and writes no marker on a dirty tree', async () => {
		const { write } = mock_tree({ is_dirty: true, is_attempted: false })
		const josh_run = vi.spyOn(josh_command, 'josh_run').mockResolvedValue({ code: 0, out: '' })
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		await backlog_drive_prime.run(OWNER)

		expect(josh_run).not.toHaveBeenCalled()
		expect(write).not.toHaveBeenCalled()
		expect(error).toHaveBeenCalledOnce()
	})

	it('names an interrupted run:prime and its clean-up on a dirty tree', async () => {
		mock_tree({ is_dirty: true, is_attempted: false })
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		await backlog_drive_prime.run(OWNER)

		expect(error).toHaveBeenCalledWith(expect.stringContaining('an interrupted `run:prime`'))
		expect(error).toHaveBeenCalledWith(expect.stringContaining('pnpm josh stash:push'))
	})

	it('skips when this owner already attempted the prime', async () => {
		mock_tree({ is_dirty: false, is_attempted: true })
		const josh_run = vi.spyOn(josh_command, 'josh_run').mockResolvedValue({ code: 0, out: '' })

		await backlog_drive_prime.run(OWNER)

		expect(josh_run).not.toHaveBeenCalled()
	})
})
