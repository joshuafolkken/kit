import { issue_cite } from '#scripts/issue/issue-cite'
import type { IssueComment } from '#scripts/issue/issue-read'

// The decision line `backlog:triage --adopt` leaves on the child, made and read here only: written by
// `backlog-triage-adopt.ts`, read by the park loop (`backlog-triage-park-loop.ts`), by the board's
// pause reason (`run-board-pause.ts`) and by `run:park`'s answered check (`run-park-answered.ts`).
const ADOPT_MARK = 'adopted park option '
const ADOPT_COMMAND = '(backlog:triage --adopt)'
const DONE_MARK = ' · parent action done: '
const OPTION_SHAPE = /^[1-9]\d*$/u

interface AdoptDecision {
	issue: string
	option: number
	reason: string
	// The parent action taken before the adopt, or `''`.
	done: string
}

function text_of(decision: AdoptDecision): string {
	const { issue, option, reason, done } = decision
	const adopted = `${ADOPT_MARK}${String(option)} ${ADOPT_COMMAND}`
	const action = done === '' ? '' : `${DONE_MARK}${done}`

	return `${issue_cite.plain_for('github', issue)}: ${adopted} — ${reason}${action}`
}

// The text test alone, for a caller that has already established trust (the answered check's sources).
// The line is a comment of its own, so only the first line is read: a park note citing the line's
// syntax further down is no decision.
function is_adopt_text(body: string): boolean {
	const [first = ''] = body.split('\n', 1)

	return first.includes(ADOPT_MARK) && first.includes(ADOPT_COMMAND)
}

function is_adopt(comment: IssueComment): boolean {
	return comment.is_trusted === true && is_adopt_text(comment.body)
}

// An adopt the child itself carries out in the lane: one with no parent action done.
function is_lane_option(comment: IssueComment | undefined): boolean {
	return comment !== undefined && !comment.body.includes(DONE_MARK)
}

// The option number a trusted decision line adopted, or `undefined` for any other comment.
function option_of(comment: IssueComment): number | undefined {
	if (!is_adopt(comment)) return undefined
	const after = comment.body.slice(comment.body.indexOf(ADOPT_MARK) + ADOPT_MARK.length)
	const [digits = ''] = after.split(` ${ADOPT_COMMAND}`, 1)

	return OPTION_SHAPE.test(digits) ? Number(digits) : undefined
}

const backlog_triage_adopted = { is_adopt, is_adopt_text, is_lane_option, option_of, text_of }

export { backlog_triage_adopted }
export type { AdoptDecision }
