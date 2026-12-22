import { josh_command } from '#scripts/josh/josh-run'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { backlog_drive_prime } from './backlog-drive-prime'

const FAILED_CODE = 3
const ERROR_TEXT = 'spawn failed'

describe('backlog_drive_prime.run', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('runs run:prime and says nothing when it succeeds', async () => {
		const josh_run = vi.spyOn(josh_command, 'josh_run').mockResolvedValue({ code: 0, out: '' })
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		await backlog_drive_prime.run()

		expect(josh_run.mock.calls[0]?.[0]).toStrictEqual(['run:prime'])
		expect(error).not.toHaveBeenCalled()
	})

	it('names the failure and its exit code, then returns so the drive continues', async () => {
		vi.spyOn(josh_command, 'josh_run').mockResolvedValue({ code: FAILED_CODE, out: '' })
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		await backlog_drive_prime.run()

		expect(error).toHaveBeenCalledWith(expect.stringContaining('run:prime` failed (exit 3)'))
	})

	it('names a thrown failure and returns', async () => {
		vi.spyOn(josh_command, 'josh_run').mockRejectedValue(new Error(ERROR_TEXT))
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		await backlog_drive_prime.run()

		expect(error).toHaveBeenCalledWith(expect.stringContaining(ERROR_TEXT))
	})
})
