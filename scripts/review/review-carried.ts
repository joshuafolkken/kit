import { issue_watch } from '#scripts/issue/issue-watch'
import { lane_session_broker } from '#scripts/lane/lane-session-broker'
import { observation_ledger_home } from '#scripts/observations/observation-ledger-home'
import { review_attest } from './review-attest'
import type { ReviewCheckout } from './review-checkout'
import { review_finding_ledger } from './review-finding-ledger'
import { review_finding_spec } from './review-finding-spec'
import { review_record_cli } from './review-record-cli'
import { review_reviewed_tree } from './review-reviewed-tree'
import { review_round } from './review-round'
import { review_stamps } from './review-stamps'

// Whether a carried review that a code brief unmarked can be carried again (joshuafolkken/kit#9284),
// judged from what the first carry left rather than from a mark anyone could write. The caller has
// already matched the verdict record to this tree.

const FIELD_SEPARATOR = ' | '
const DATE_FIELD_INDEX = 3

// A ledger line's date carries no time of day, and the first carry may have run on another day.
function undated(line: string): string {
	return line
		.trim()
		.split(FIELD_SEPARATOR)
		.filter((_field, index) => index !== DATE_FIELD_INDEX)
		.join(FIELD_SEPARATOR)
}

function sorted_undated(lines: ReadonlyArray<string>): string {
	return lines
		.map((line) => undated(line))
		.toSorted((left, right) => left.localeCompare(right))
		.join('\n')
}

// The issue's own code lines in its latest round: another issue's, an interaction review's and a fix
// round's lines may follow the same boundary.
function recorded_lines(content: string, issue: number): ReadonlyArray<string> {
	return review_finding_ledger
		.latest_round(content, issue)
		.split('\n')
		.filter((line) => review_finding_ledger.issue_dispositions(line, issue).length > 0)
}

// Whether the issue's latest recorded round holds exactly these positionals, as `review:record` writes
// them. A positional it would refuse matches nothing.
function is_recorded_as(
	content: string,
	issue: number,
	positionals: ReadonlyArray<string>,
): boolean {
	const findings = positionals.flatMap(
		(positional) => review_finding_spec.parse_positional(positional)?.finding ?? [],
	)

	if (findings.length !== positionals.length) return false

	const expected = review_record_cli.build_lines({ issue, findings }, '')

	return sorted_undated(recorded_lines(content, issue)) === sorted_undated(expected)
}

// Findings are dated from the carry, not from the brief: a second brief may follow a review that wrote
// findings nobody recorded. A round-2 brief is not the one `run:chain` opens: its final round is due.
function is_unanswered(checkout: ReviewCheckout, reviewed_at: string): boolean {
	const { root } = checkout
	const { findings } = lane_session_broker.review_paths(root, review_attest.REVIEW_SLOT.CODE)

	if (review_attest.is_written_since(findings, reviewed_at)) return false

	return review_round.current(root) === '1' && review_attest.is_unattested_on(checkout, root)
}

// A person's update unread, or taken in since the first carry: the review read the earlier
// specification, and a second carry would date it after the update that `issue-watch-gate.ts` refuses
// it for. As there, no watch record is no update.
function is_updated_since(reviewed_at: string, root: string): boolean {
	const record = issue_watch.read_record(root)

	if (record === undefined) return false

	return record.pending !== undefined || record.acknowledged_at > reviewed_at
}

// The brief opened after the carry's own reviewed-tree record, no review answered it, and the issue
// is the one that record was carried for.
function is_lost_to_brief(checkout: ReviewCheckout): boolean {
	const reviewed_at = review_stamps.reviewed_stamp.read()?.taken_at

	if (reviewed_at === undefined || is_updated_since(reviewed_at, checkout.root)) return false

	return (
		!review_attest.is_briefed_since(reviewed_at, checkout.root) &&
		is_unanswered(checkout, reviewed_at)
	)
}

async function is_lost_carry(
	checkout: ReviewCheckout,
	issue: number,
	positionals: ReadonlyArray<string>,
): Promise<boolean> {
	if (!is_lost_to_brief(checkout) || !(await review_reviewed_tree.is_identical_here())) return false

	const content = await observation_ledger_home.read(checkout.root)

	return content !== undefined && is_recorded_as(content, issue, positionals)
}

const review_carried = { is_lost_carry, is_recorded_as }

export { review_carried }
