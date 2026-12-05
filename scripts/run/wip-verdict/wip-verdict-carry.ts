// joshuafolkken/kit#9236: a lane that took a wip branch in reuses that branch's gate and review verdicts
// when its own committed tree is the recorded one. **No skip of its own**: on a match it writes the
// records the existing "nothing changed" checks read, from this worktree's own tree — the interaction
// review's `ri:` round among them where the verdict carries one (joshuafolkken/kit#9327). E2E, CI and the
// attestation check read none of them. Anything but a match writes nothing.

import { check_reuse } from '#scripts/gate/check-reuse'
import { gate_tree } from '#scripts/gate/gate-tree'
import { error_text } from '#scripts/lib/error-message'
import { review_attest } from '#scripts/review/review-attest'
import { review_carried } from '#scripts/review/review-carried'
import { review_checkout, type ReviewCheckout } from '#scripts/review/review-checkout'
import { review_interaction } from '#scripts/review/review-interaction'
import { review_record } from '#scripts/review/review-record'
import { review_record_cli } from '#scripts/review/review-record-cli'
import { review_reviewed_tree } from '#scripts/review/review-reviewed-tree'
import { review_round_one_blobs } from '#scripts/review/review-round-one-blobs'
import { review_stamps } from '#scripts/review/review-stamps'
import { run_ship_body_draft } from '#scripts/run/ship/run-ship-body-draft'
import { wip_verdict_here } from './wip-verdict-here'
import { wip_verdict_moved, type Crossing } from './wip-verdict-moved'
import { wip_verdict_record, type VerdictIdentity, type VerdictRecord } from './wip-verdict-record'
import { wip_verdict_resume } from './wip-verdict-resume'

const SUCCESS = 0
const VOUCHED = 'nothing to carry — this worktree already has a carried or attested review'
const BRIEFED = 'a code brief is already open in this worktree'
const RECORDED = 'the issue already has a review record'
const REFUSED = 'review:record refused the recorded findings'
const UNWRITTEN = 'the reviewed tree could not be recorded'

interface Match {
	record: VerdictRecord
	crossing?: Crossing | undefined
}

type MatchRead = Match | { miss: string }

// The record for this exact tree, else the branch's newest record measured across a `main` merge
// (joshuafolkken/kit#9302). Both need this worktree's inputs to be the recorded ones.
async function found_for(identity: VerdictIdentity): Promise<MatchRead> {
	const exact = wip_verdict_record.read(identity)

	if ('record' in exact) return exact

	const latest = wip_verdict_record.latest_for(identity.branch)

	if (latest?.inputs !== identity.inputs) return exact

	const crossed = await wip_verdict_moved.cross(latest, identity.tree)

	if ('miss' in crossed) return { miss: `${exact.miss}; across main: ${crossed.miss}` }

	return { record: latest, crossing: crossed.crossing }
}

// The record for this tree, once this worktree's inputs and branch agree with it.
async function matched(branch: string): Promise<MatchRead> {
	const here = await wip_verdict_here.read_identity(branch)

	if ('miss' in here) return here

	const found = await found_for(here.identity)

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
// the record an earlier run left. Across a merge only the untouched checks go green, and no whole-gate
// stamp is written: the gate runs, re-running the touched checks and every check with no declared inputs.
async function write_stamps({ record, crossing }: Match): Promise<void> {
	const tree = await gate_tree.read_gate_tree()
	const { files, base } = tree
	const blobs = review_round_one_blobs.capture(Object.keys(files))
	const rerun = crossing?.rerun ?? []

	review_stamps.reviewed_stamp.remove()
	await review_reviewed_tree.record()
	review_stamps.round_one_stamp.write(files, { base, blobs })
	check_reuse.write_green_labels(
		record.gate.checks.filter((label) => !rerun.includes(label)),
		tree,
	)
	if (crossing === undefined) review_stamps.gate_stamp.write(files, { base })
}

function listed(labels: ReadonlyArray<string>): string {
	return labels.length === 0 ? 'none' : labels.join(', ')
}

// What was not checked again and why, for the run output and the pull request (ac-250110ad).
function summary({ record, crossing }: Match): string {
	const tree = wip_verdict_record.short(record.tree)

	if (crossing === undefined) return `reused tree ${tree} (gate + review rounds)`

	const skipped = record.gate.checks.filter((label) => !crossing.rerun.includes(label))

	return [
		`reused tree ${tree} across a main merge of ${String(crossing.moved.length)} files (review rounds)`,
		`skipped: ${listed(skipped)} (no input moved)`,
		`re-run: ${listed(crossing.rerun)} (an input moved) and every check with no declared inputs`,
	].join(' — ')
}

// The mark that makes the review reusable is written after every record it stands on, so a failure
// before it skips no review. A brief's pointer goes after the mark, which is inert beside it: dropped
// first, a failure would leave neither, and the attestation check would require nothing.
async function write_carry(checkout: ReviewCheckout, match: Match): Promise<string> {
	await write_stamps(match)
	mark_carried(checkout)
	review_attest.drop_code(checkout.root)

	return summary(match)
}

async function code_outcome(
	checkout: ReviewCheckout,
	issue: string,
	match: Match,
): Promise<string> {
	const is_briefed = review_attest.read_pointer(checkout.root) !== undefined
	const refusal = is_briefed
		? await brief_refusal(checkout, issue, match.record)
		: await record_review(issue, match.record)

	return refusal === undefined ? await write_carry(checkout, match) : `not reused — ${refusal}`
}

function not_reused(error: unknown): string {
	return `not reused — ${error_text.message_of(error)}`
}

// The code half fails on its own, so an interaction round already recorded keeps its line.
async function guarded_code(
	checkout: ReviewCheckout,
	issue: string,
	match: Match,
): Promise<string> {
	try {
		return await code_outcome(checkout, issue, match)
	} catch (error: unknown) {
		return not_reused(error)
	}
}

// **The interaction review's round rides the same match** (joshuafolkken/kit#9327), recorded as the
// issue's `ri:` line only while the issue still lacks one. A `main` merge that moved the run tooling
// changes what the pass read, so the lane runs it again. Recorded before the code round, whose
// `review:record` would otherwise announce the pass as due.
async function record_interaction(
	issue: string,
	tree: string,
	findings: ReadonlyArray<string>,
): Promise<string | undefined> {
	if ((await review_interaction.status(Number(issue))) !== 'missing') return undefined

	const code = await review_record_cli.run(
		['--issue', issue, '--interaction', ...findings],
		new Date(),
	)

	return code === SUCCESS
		? `reused the interaction review of tree ${wip_verdict_record.short(tree)}`
		: `interaction review not reused — ${REFUSED}`
}

async function interaction_outcome(issue: string, match: Match): Promise<string | undefined> {
	const { interaction, tree } = match.record
	if (interaction === undefined) return undefined
	const moved = review_interaction.due_paths(match.crossing?.moved ?? [])

	if (moved.length > 0) return `interaction review not reused — main moved ${moved.join(', ')}`

	return await record_interaction(issue, tree, interaction.findings)
}

async function carried(issue: string, branch: string): Promise<ReadonlyArray<string>> {
	const checkout = await review_checkout.read_checkout()

	wip_verdict_resume.remember(checkout.branch, branch)

	if (is_reviewed(checkout)) return [VOUCHED]

	const found = await matched(branch)

	if ('miss' in found) return [`not reused — ${found.miss}`]

	const interaction = await interaction_outcome(issue, found)
	const code = await guarded_code(checkout, issue, found)

	return interaction === undefined ? [code] : [code, interaction]
}

async function outcome(issue: string, branch: string): Promise<ReadonlyArray<string>> {
	try {
		return await carried(issue, branch)
	} catch (error: unknown) {
		return [not_reused(error)]
	}
}

// The line lands in the run output and in the ship body draft, so the pull request keeps what the lane
// did not check again (ac-250110ad). A draft that cannot take it leaves the output line alone.
async function note(issue: string, line: string): Promise<void> {
	try {
		await run_ship_body_draft.note(issue, line)
	} catch {
		// The output line above already carries it.
	}
}

async function carry(issue: string, branch: string): Promise<void> {
	const outcomes = await outcome(issue, branch)
	const lines = outcomes.map((text) => `wip verdict: ${text}`)

	for (const line of lines) console.info(line)
	await note(issue, lines.join('\n'))
}

const wip_verdict_carry = { carry }

export { wip_verdict_carry }
