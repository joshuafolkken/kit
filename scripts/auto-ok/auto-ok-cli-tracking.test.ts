import { listing_outcome } from '#scripts/gh/git-gh-issue-list-fixture'
import type { OpenListing } from '#scripts/git/git-schemas'
import { EPIC_LABEL, RUN_MANUAL_LABEL } from '#scripts/issue/issue-labels'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { auto_ok_cli } from './auto-ok-cli'
import { auto_ok_fixture, CREATED_EARLIER } from './auto-ok-fixture'

// joshuafolkken/kit#8220: a whole open listing the plan read already holds answers the epics, so the
// `epic` label listing is read only when that listing is cut or absent.

vi.mock('#scripts/gh/git-gh-command', () => ({
	git_gh_command: { issue_list_by_label: vi.fn() },
}))

const { git_gh_command } = await import('#scripts/gh/git-gh-command')
const epic_list = vi.mocked(git_gh_command.issue_list_by_label)
const { issue, epic_listing } = auto_ok_fixture
const EPIC = 800
const CHILD = 42
const OPEN: OpenListing = {
	rows: [{ ...issue(EPIC, CREATED_EARLIER, [EPIC_LABEL]), body: `- [ ] #${String(CHILD)}` }],
	is_capped: false,
}

beforeEach(() => {
	epic_list.mockReset()
	epic_list.mockResolvedValue(listing_outcome(epic_listing([{ number: EPIC, children: [CHILD] }])))
})

describe('auto_ok_cli.fetch_tracking with an open listing', () => {
	it('draws the tracking from a whole listing without reading the epic label', async () => {
		const tracking = await auto_ok_cli.fetch_tracking(1, OPEN)

		expect(tracking).toStrictEqual({
			kind: 'read',
			index: new Map([[CHILD, [EPIC]]]),
			refused: new Set(),
			cutoff: 'none',
		})
		expect(epic_list).not.toHaveBeenCalled()
	})

	// joshuafolkken/kit#9234: either read carries the labels of an epic that has no `auto-ok`.
	it.each([
		['a whole open listing', false],
		['the epic label listing', true],
	])('names an epic no pickup takes, read from %s', async (_case, is_capped) => {
		const refused = {
			number: EPIC,
			body: '',
			labels: [{ name: EPIC_LABEL }, { name: RUN_MANUAL_LABEL }],
		}
		const rows = [{ ...issue(EPIC, CREATED_EARLIER, [EPIC_LABEL, RUN_MANUAL_LABEL]), body: '' }]

		epic_list.mockResolvedValue(listing_outcome(JSON.stringify([refused])))

		const tracking = await auto_ok_cli.fetch_tracking(1, { rows, is_capped })

		expect(tracking).toMatchObject({ kind: 'read', refused: new Set([EPIC]) })
	})

	it('falls back to the epic label listing when the open listing was cut', async () => {
		const tracking = await auto_ok_cli.fetch_tracking(1, { ...OPEN, is_capped: true })

		expect(tracking).toMatchObject({ kind: 'read', index: new Map([[CHILD, [EPIC]]]) })
		expect(epic_list).toHaveBeenCalledWith(EPIC_LABEL, auto_ok_cli.LISTING_LIMIT)
	})
})
