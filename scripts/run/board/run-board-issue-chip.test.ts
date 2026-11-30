import { describe, expect, it } from 'vitest'
import { run_board_issue_chip } from './run-board-issue-chip'
import type { RepoLink } from './run-board-link'

// The repository's issue chip: drawn once the repository is named and its count read, each count its
// own issue list's link, grouped as English writes thousands.

const REPO = 'joshuafolkken/kit'
const COUNT = { open: 87, closed: 6912 }

// A link that shows where it points.
function marked(...[text, page]: Parameters<RepoLink>): string {
	return `[${text}](${page})`
}

describe('run_board_issue_chip.part_of', () => {
	it('draws the open and closed counts, each opening its own list', () => {
		expect(run_board_issue_chip.part_of(REPO, COUNT, marked)).toBe('📮 [87](open)/[6,912](closed)')
	})

	it('draws nothing before the repository is named or the count read', () => {
		expect(run_board_issue_chip.part_of(undefined, COUNT, marked)).toBeUndefined()
		expect(run_board_issue_chip.part_of(REPO, undefined, marked)).toBeUndefined()
	})
})
