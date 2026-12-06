import { git_stash } from '#scripts/git/stash/git-stash'
import { josh_command } from '#scripts/josh/josh-run'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backlog_drive_latest } from './backlog-drive-latest'
import { backlog_drive_launch } from './backlog-drive-launch'

const ISSUE = '9440'
const OWN_STASH = backlog_drive_launch.issue_latest_stash(ISSUE)
const KEPT = 'required\ndevEngines: kept\n✔ overrides unchanged since HEAD\noverrides: keep'

beforeEach(() => {
	vi.spyOn(git_stash, 'list').mockResolvedValue([])
	vi.spyOn(josh_command, 'josh_run')
		.mockResolvedValueOnce({ code: 0, out: KEPT })
		.mockResolvedValue({ code: 0, out: `stashed\nStashed as "${OWN_STASH}".` })
})

afterEach(() => {
	vi.restoreAllMocks()
})

// joshuafolkken/kit#9441: the driver's own ports, not a fake — the primary checkout's state and the
// josh runner the update goes through.
describe('backlog_drive_latest.update through its default ports', () => {
	it('runs josh latest owed now and forwarding stderr on a clean primary', async () => {
		vi.spyOn(git_stash, 'has_stashable_changes').mockResolvedValue(false)

		await expect(backlog_drive_latest.update(ISSUE)).resolves.toBe(true)
		expect(josh_command.josh_run).toHaveBeenNthCalledWith(1, ['latest:if-required'], {
			should_forward_stderr: true,
			environment: { JOSH_LATEST_MAX_AGE_HOURS: '0.0001' },
		})
	})

	it('never runs josh latest on a dirty primary', async () => {
		vi.spyOn(git_stash, 'has_stashable_changes').mockResolvedValue(true)

		await expect(backlog_drive_latest.update(ISSUE)).resolves.toBe(false)
		expect(josh_command.josh_run).not.toHaveBeenCalled()
	})
})
