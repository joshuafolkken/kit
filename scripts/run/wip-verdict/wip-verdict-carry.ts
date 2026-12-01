// joshuafolkken/kit#9236: a lane that took a wip branch in reuses that branch's gate and review verdicts
// when its own committed tree is the recorded one. **No skip of its own**: on a match it writes the
// records the existing "nothing changed" checks read, from this worktree's own tree. The interaction
// review, E2E, CI and the attestation check read none of them. Anything but a match writes nothing.

import { check_reuse } from '#scripts/gate/check-reuse'
import { gate_tree } from '#scripts/gate/gate-tree'
import { error_text } from '#scripts/lib/error-message'
import { review_attest } from '#scripts/review/review-attest'
import { review_carried } from '#scripts/review/review-carried'
import { review_checkout, type ReviewCheckout } from '#scripts/review/review-checkout'
import { review_record } from '#scripts/review/review-record'
import { review_record_cli } from '#scripts/review/review-record-cli'
import { review_reviewed_tree } from '#scripts/review/review-reviewed-tree'
import { review_round_one_blobs } from '#scripts/review/review-round-one-blobs'
import { review_stamps } from '#scripts/review/review-stamps'
import { wip_verdict_here } from './wip-verdict-here'
import { wip_verdict_record, type VerdictRead, type VerdictRecord } from './wip-verdict-record'

const SUCCESS = 0
const VOUCHED = 'nothing to carry — this worktree already has a carried or attested review'
const BRIEFED = 'a code brief is already open in this worktree'
const RECORDED = 'the issue already has a review record'
const REFUSED = 'review:record refused the recorded findings'
const UNWRITTEN = 'the reviewed tree could not be recorded'

// The record for this tree, once this worktree's tree, inputs and branch all agree with it.
async function matched(branch: string): Promise<VerdictRead> {
	const here = await wip_verdict_here.read_identity(branch)

	if ('miss' in here) return here

	const found = wip_verdict_record.read(here.identity)

	if ('miss' in found) return found

	const open = wip_verdict_here.open_finding(found.record.review.findings)

	return open === undefined ? found : { miss: open }
}

// The mark never vouches beside a code pointer (`review_attest.is_vouched_on`), so beside one only the
// carry that very brief unmarked is made again (joshuafolkken/kit#9284): its round is on the issue
// already, so nothing is recorded. Any other pointer stays: the attestation check reads it.
async function brief_refusal(
	checkout: ReviewCheckout,
	issue: string,
	record: VerdictRecord,
): Promise<string | undefined> {
	const { findings } = record.review
	const is_ours = await review_carried.is_lost_carry(checkout, Number(issue), findings)

	return is_ours ? undefined : BRIEFED
}

// A review record this issue already has is never overwritten: it may hold a finding left open.
async function record_review(issue: string, record: VerdictRecord): Promise<string | undefined> {
	const present = await review_record.check(Number(issue))

	if (present.status === 'ok') return RECORDED

	const argv = ['--issue', issue, ...record.review.findings]
	const code = await review_record_cli.run(argv, new Date())

	return code === SUCCESS ? undefined : REFUSED
}

// Whether a review already stands behind this worktree's own reviewed-tree record.
function is_reviewed(checkout: ReviewCheckout): boolean {
	const taken_at = review_stamps.reviewed_stamp.read()?.taken_at

	if (taken_at === undefined) return review_attest.is_attested_on(checkout, checkout.root)

	return review_attest.is_vouched_on(checkout, taken_at, checkout.root)
}

// Written only behind the reviewed-tree record it names.
function mark_carried(checkout: ReviewCheckout): void {
	const taken_at = review_stamps.reviewed_stamp.read()?.taken_at

	if (taken_at === undefined) throw new Error(UNWRITTEN)

	review_attest.record_carried(checkout, taken_at)
}

// The old reviewed-tree record goes first: `record` swallows a failed write, and the mark must not name
// the record an earlier run left.
async function write_stamps(record: VerdictRecord): Promise<void> {
	const tree = await gate_tree.read_gate_tree()
	const { files, base } = tree
	const blobs = review_round_one_blobs.capture(Object.keys(files))

	review_stamps.reviewed_stamp.remove()
	await review_reviewed_tree.record()
	review_stamps.round_one_stamp.write(files, { base, blobs })
	check_reuse.write_green_labels(record.gate.checks, tree)
	review_stamps.gate_stamp.write(files, { base })
}

// The mark that makes the review reusable is written after every record it stands on, so a failure
// before it skips no review. A brief's pointer goes after the mark, which is inert beside it: dropped
// first, a failure would leave neither, and the attestation check would require nothing.
async function write_carry(checkout: ReviewCheckout, record: VerdictRecord): Promise<string> {
	await write_stamps(record)
	mark_carried(checkout)
	review_attest.drop_code(checkout.root)

	return `reused tree ${wip_verdict_record.short(record.tree)} (gate + review rounds)`
}

async function carried(issue: string, branch: string): Promise<string> {
	const checkout = await review_checkout.read_checkout()

	if (is_reviewed(checkout)) return VOUCHED

	const found = await matched(branch)

	if ('miss' in found) return `not reused — ${found.miss}`

	const is_briefed = review_attest.read_pointer(checkout.root) !== undefined
	const refusal = is_briefed
		? await brief_refusal(checkout, issue, found.record)
		: await record_review(issue, found.record)

	return refusal === undefined
		? await write_carry(checkout, found.record)
		: `not reused — ${refusal}`
}

async function outcome(issue: string, branch: string): Promise<string> {
	try {
		return await carried(issue, branch)
	} catch (error: unknown) {
		return `not reused — ${error_text.message_of(error)}`
	}
}

async function carry(issue: string, branch: string): Promise<void> {
	console.info(`wip verdict: ${await outcome(issue, branch)}`)
}

const wip_verdict_carry = { carry }

export { wip_verdict_carry }
