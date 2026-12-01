import type { RepoLink } from './run-board-link'

// The repository's issue chip as `run:board`'s first line ends on it — `📮 87/6,912`. Drawn from a
// count already read (`run-board-issue-count.ts` reads it), so a board drawn where it is watched
// (joshuafolkken/kit#9182) draws it without the GitHub client.

const ICON = '📮'
const LOCALE = 'en-US'

interface IssueCount {
	open: number
	closed: number
}

// The chip, drawn only once the plan has named the repository and its count has been read; each count
// opens its own issue list (joshuafolkken/kit#7089).
function part_of(
	repo: string | undefined,
	count: IssueCount | undefined,
	link: RepoLink,
): string | undefined {
	if (repo === undefined || count === undefined) return undefined

	const open = link(count.open.toLocaleString(LOCALE), 'open')
	const closed = link(count.closed.toLocaleString(LOCALE), 'closed')

	return `${ICON} ${open}/${closed}`
}

const run_board_issue_chip = { part_of }

export { run_board_issue_chip }
export type { IssueCount }
