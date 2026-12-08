import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { git_command } from '#scripts/git/git-command'
import { vi } from 'vitest'
import { lane_dispatch_dependency } from './lane-dispatch-dependency'
import { lane_reap_settle } from './lane-reap-settle'
import { lane_residents } from './lane-residents'
import { lane_seat_ownership } from './lane-seat-ownership'
import { lane_seat_start } from './lane-seat-start'
import { lane_transition_guards } from './lane-transition-guards'

function mock_ownership(): void {
	vi.spyOn(lane_seat_ownership, 'snapshot').mockResolvedValue({
		running: new Set(),
		ports: new Set(),
	})
}

function mock_start(): void {
	vi.spyOn(lane_dispatch_dependency, 'check').mockResolvedValue(undefined)
	// A fixture lane has no real branch or work tree; the guards' own test covers their reads.
	vi.spyOn(lane_transition_guards, 'blocked').mockResolvedValue(undefined)
	// Which labels refuse a dispatch is `lane-dispatch-prepare.test.ts`'s.
	vi.spyOn(git_gh_issue_write, 'read_label_names').mockResolvedValue([])
	// The fixture lane's own directory holds its setting; where a linked tree reads it is
	// `lane-dispatch-prepare-settings.test.ts`'s (joshuafolkken/kit#9576).
	vi.spyOn(git_command, 'git_directories').mockResolvedValue([])
	vi.spyOn(lane_seat_start, 'start').mockImplementation(
		async (seated, action) => await action(seated),
	)
	vi.spyOn(lane_seat_start, 'environment').mockReturnValue({})
}

function mock_stop(): void {
	vi.spyOn(lane_residents, 'end_residents').mockReturnValue([])
	vi.spyOn(lane_reap_settle, 'settle').mockResolvedValue([])
}

const lane_seat_fixture = { mock_ownership, mock_start, mock_stop }

export { lane_seat_fixture }
