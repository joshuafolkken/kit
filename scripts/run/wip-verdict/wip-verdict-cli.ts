// `josh wip:verdict --record <name> --rounds <n> [--interaction <n>=<disposition>...] [<finding spec>...]`
// (joshuafolkken/kit#9236): the last step of finishing a wip branch — its gate and review verdicts, kept
// for the lane that takes it in. It rereads this worktree's own records first and writes nothing unless
// each stands on the committed tree.

import { check_reuse } from '#scripts/gate/check-reuse'
import { gate_skip } from '#scripts/gate/gate-skip'
import { gate_tree, type GateTree } from '#scripts/gate/gate-tree'
import { verification_inputs } from '#scripts/gate/verification-inputs'
import { whole_tree_reuse } from '#scripts/gate/whole-tree-reuse'
import { git_ancestor } from '#scripts/git/git-ancestor'
import { git_command } from '#scripts/git/git-command'
import { file_map_stamp, type FileMapStamp } from '#scripts/josh/file-map-stamp'
import { cli_entry } from '#scripts/lib/cli-entry'
import { cli_flags } from '#scripts/lib/cli-flags'
import { error_text } from '#scripts/lib/error-message'
import { review_attest } from '#scripts/review/review-attest'
import { review_checkout, type ReviewCheckout } from '#scripts/review/review-checkout'
import { review_interaction } from '#scripts/review/review-interaction'
import { review_level_here } from '#scripts/review/review-level-here'
import { review_record_slot } from '#scripts/review/review-record-slot'
import { review_round } from '#scripts/review/review-round'
import { review_stamps } from '#scripts/review/review-stamps'
import { run_handoff_args } from '#scripts/run/handoff/run-handoff-args'
import { run_handoff_wip } from '#scripts/run/handoff/run-handoff-wip'
import { wip_verdict_here } from './wip-verdict-here'
import { wip_verdict_moved } from './wip-verdict-moved'
import { wip_verdict_record, type VerdictRecord } from './wip-verdict-record'

const USAGE =
	'Usage: josh wip:verdict --record <name> --rounds <1|2> [--interaction <n>=<disposition>...] ["[<disposition> ]<category>:<severity>:<file>"...]'
const OPTIONS = {
	record: { type: 'string' },
	rounds: { type: 'string' },
	interaction: { type: 'string', multiple: true },
} as const
const GATE_DUE = `run \`pnpm josh gate ${whole_tree_reuse.WHOLE_TREE_FLAG}\` on this tree first`
const REVIEW_DUE =
	'no attested review of this branch read this exact tree: brief, review and attest it'
// Only a branch edit after the attested review reaches the cap's route; a `main` merge made no fix.
const EDITED_AFTER_REVIEW = `${REVIEW_DUE} — past the 2-round cap that review is the owner's call; without it, revert the post-review fix and record its finding \`dropped\` if Low`
const INTERACTION_DUE =
	'this change needs the interaction review and none was attested after the last code brief: run `pnpm josh review:brief --interaction`, its `reviewer` with `review:submit --interaction`, and attest it'
const INTERACTION_AGAIN =
	'run the interaction review again: `pnpm josh review:brief --interaction`, its `reviewer` with `review:submit --interaction`, and attest it'
const INTERACTION_FLAG = '--interaction'
// The undisposed-Low refusal is worded for `review:record`; here a positional is a code finding spec, so
// a bare `1=dropped` fails as "not a finding spec" (2026-12-17).
const OVERRIDE_ROUTE = ` — in wip:verdict pass each override as \`${INTERACTION_FLAG} <n>=<disposition>\``
const SUCCESS = 0
const FAILURE = 1

interface VerdictRequest {
	branch: string
	rounds: string
	findings: Array<string>
	interaction: Array<string>
}

type Verdicts = Pick<VerdictRecord, 'gate' | 'review' | 'interaction'>

function request_of(argv: ReadonlyArray<string>): VerdictRequest {
	const parsed = cli_flags.arguments_of(argv, OPTIONS)

	if (parsed === undefined) throw new Error(USAGE)

	const { values, positionals } = parsed
	const branch = run_handoff_args.wip_branch(values.record)

	if (branch === undefined || values.rounds === undefined) throw new Error(USAGE)

	return {
		branch,
		rounds: values.rounds,
		findings: [...positionals],
		interaction: [...(values.interaction ?? [])],
	}
}

// The gate's pass time, refused unless the ship's own whole-tree gate would reuse it on this tree.
async function gate_time(tree: GateTree): Promise<string> {
	const reuse = gate_skip.gate_reuse(tree.files, tree.base)

	if ('miss' in reuse) throw new Error(`no reusable gate pass (${reuse.miss}) — ${GATE_DUE}`)

	if (!(await whole_tree_reuse.is_reused(tree, check_reuse.DEFAULT_RECORDS))) {
		throw new Error(`a whole-tree check has no reusable pass — ${GATE_DUE}`)
	}

	return reuse.stamp.taken_at
}

async function gate_verdict(tree: GateTree): Promise<VerdictRecord['gate']> {
	const taken_at = await gate_time(tree)
	const green = await check_reuse.reusable_checks(verification_inputs.DECLARED_LABELS, tree)

	return { taken_at, checks: [...green.keys()] }
}

// The last code brief, its review attested on this branch.
function attested_brief(checkout: ReviewCheckout): FileMapStamp {
	const briefed = review_stamps.briefed_stamp.read()
	const is_attested =
		briefed !== undefined &&
		review_attest.is_attested_on(checkout, checkout.root) &&
		review_attest.is_briefed_since(briefed.taken_at, checkout.root)

	if (!is_attested) throw new Error(REVIEW_DUE)

	return briefed
}

async function merged_moves(briefed: FileMapStamp, tree: GateTree): Promise<ReadonlyArray<string>> {
	const read = await wip_verdict_moved.since_stamp(briefed, tree)

	if ('miss' in read) throw new Error(`${REVIEW_DUE} (${read.miss})`)

	return read.moved
}

// What moved since the attested brief's tree: nothing on the same base, or across a moved base a `main`
// merge alone that touched no reader of the branch's change (joshuafolkken/kit#9695).
async function reviewed_moves(
	tree: GateTree,
	checkout: ReviewCheckout,
): Promise<ReadonlyArray<string>> {
	const briefed = attested_brief(checkout)

	if (!file_map_stamp.describes_base(briefed, tree.base)) return await merged_moves(briefed, tree)

	if (file_map_stamp.changed_since(briefed, tree.files).length > 0) {
		throw new Error(EDITED_AFTER_REVIEW)
	}

	return []
}

function assert_round(request: VerdictRequest, checkout: ReviewCheckout): void {
	const round = review_round.current(checkout.root)

	if (request.rounds !== round) throw new Error(`the last review here is round ${round}`)
}

// Level `low` ran no review, so no round here is checked: its record is the zero-finding round.
function review_verdict(
	request: VerdictRequest,
	checkout: ReviewCheckout,
	is_low: boolean,
): VerdictRecord['review'] {
	if (!is_low) assert_round(request, checkout)

	const open = wip_verdict_here.open_finding(request.findings)

	if (open !== undefined) throw new Error(open)

	return { rounds: Number(request.rounds), findings: request.findings }
}

// A `main` merge after the code brief that moved the run tooling needs the interaction review again, as
// the take-in does, unless its brief was taken on a head that holds the merged base.
async function assert_interaction_read_merge(
	checkout: ReviewCheckout,
	moved: ReadonlyArray<string>,
	base: string | undefined,
): Promise<void> {
	const due = review_interaction.due_paths(moved)

	if (due.length === 0) return

	const { INTERACTION } = review_attest.REVIEW_SLOT
	const head = review_attest.attested_head(checkout, checkout.root, INTERACTION)
	const has_read = head !== undefined && base !== undefined

	if (has_read && (await git_ancestor.is_ancestor(base, head))) return

	throw new Error(`main moved ${due.join(', ')} — ${INTERACTION_AGAIN}`)
}

// Only the undisposed-Low refusal is answered by an override, so only it names the override route.
function slot_refusal(refusal: string): string {
	if (!refusal.includes(review_record_slot.UNDISPOSED_MARK)) return refusal

	return `${refusal}${OVERRIDE_ROUTE}`
}

// A code brief drops the interaction pointer, so an attested one read at least the code review's tree.
function attested_findings(request: VerdictRequest, checkout: ReviewCheckout): Array<string> {
	const { INTERACTION } = review_attest.REVIEW_SLOT

	if (!review_attest.is_attested_on(checkout, checkout.root, INTERACTION)) {
		throw new Error(INTERACTION_DUE)
	}

	const expansion = review_record_slot.expand([
		'--from-slot',
		INTERACTION_FLAG,
		...request.interaction,
	])

	if (expansion.refusal !== undefined) throw new Error(slot_refusal(expansion.refusal))

	return expansion.argv.filter((argument) => argument !== INTERACTION_FLAG)
}

// The interaction review's findings where the change needs the pass (joshuafolkken/kit#9327), else none.
async function interaction_verdict(
	request: VerdictRequest,
	checkout: ReviewCheckout,
	moved: ReadonlyArray<string>,
	base: string | undefined,
): Promise<VerdictRecord['interaction']> {
	if ((await review_interaction.pending()) !== 'missing') return undefined

	await assert_interaction_read_merge(checkout, moved, base)

	const findings = attested_findings(request, checkout)
	const open = wip_verdict_here.open_finding(findings)

	if (open !== undefined) throw new Error(open)

	return { findings }
}

async function verdicts_of(
	request: VerdictRequest,
	tree: GateTree,
	checkout: ReviewCheckout,
): Promise<Verdicts> {
	const is_low = await review_level_here.is_low()
	const moved = is_low ? [] : await reviewed_moves(tree, checkout)
	const review = review_verdict(request, checkout, is_low)
	const interaction = await interaction_verdict(request, checkout, moved, tree.base)
	const gate = await gate_verdict(tree)

	return { gate, review, interaction }
}

async function assert_at_tip(branch: string, head: string): Promise<void> {
	if ((await run_handoff_wip.resolve_commit(`refs/heads/${branch}`)) === head) return

	throw new Error(`HEAD is not the tip of ${branch}`)
}

async function fetch_default(default_branch: string): Promise<void> {
	try {
		await git_command.fetch_branch(default_branch)
	} catch (error: unknown) {
		throw new Error(`could not fetch origin/${default_branch} (${error_text.message_of(error)})`, {
			cause: error,
		})
	}
}

// joshuafolkken/kit#9670: a verdict taken on an old main leaves the drift to the lane that takes it in.
// After the merge the review stands unless the merge touched the branch's change (joshuafolkken/kit#9695).
// Main that moved after the last brief: the bare finish merges it in and reruns the related checks.
async function assert_has_main(branch: string, head: string): Promise<void> {
	const default_branch = await git_command.get_default_branch()

	await fetch_default(default_branch)

	if (await git_ancestor.is_ancestor(`origin/${default_branch}`, head)) return

	throw new Error(
		`this branch does not contain the latest origin/${default_branch} — run \`pnpm josh wip:finish ${branch}\` (it merges main in), then \`pnpm josh gate --whole-tree\`, then record; the review is asked again only where the merge touched the branch's change`,
	)
}

async function verified(request: VerdictRequest): Promise<VerdictRecord> {
	const checkout = await review_checkout.read_checkout()

	await assert_at_tip(request.branch, checkout.head)
	const here = await wip_verdict_here.read_identity(request.branch)

	if ('miss' in here) throw new Error(here.miss)

	await assert_has_main(request.branch, checkout.head)

	const tree = await gate_tree.read_gate_tree()
	const verdicts = await verdicts_of(request, tree, checkout)
	const { files } = tree
	const base = wip_verdict_record.commit_of(tree.base)

	return { ...here.identity, ...verdicts, created_at: new Date().toISOString(), base, files }
}

async function record(request: VerdictRequest): Promise<void> {
	const verdict = await verified(request)
	const target = wip_verdict_record.write(verdict)

	if (target === undefined) throw new Error('no shared git directory to write to')

	console.info(`wip verdict: recorded tree ${wip_verdict_record.short(verdict.tree)} at ${target}`)
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	try {
		await record(request_of(argv))

		return SUCCESS
	} catch (error: unknown) {
		console.error(`wip verdict: not recorded — ${error_text.message_of(error)}`)

		return FAILURE
	}
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const wip_verdict_cli = { run }

if (cli_entry.is_main(import.meta.url)) await main(cli_entry.command_arguments())

export { wip_verdict_cli }
