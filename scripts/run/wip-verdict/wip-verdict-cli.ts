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
import { file_map_stamp } from '#scripts/josh/file-map-stamp'
import { cli_entry } from '#scripts/lib/cli-entry'
import { cli_flags } from '#scripts/lib/cli-flags'
import { error_text } from '#scripts/lib/error-message'
import { review_attest } from '#scripts/review/review-attest'
import { review_checkout, type ReviewCheckout } from '#scripts/review/review-checkout'
import { review_interaction } from '#scripts/review/review-interaction'
import { review_record_slot } from '#scripts/review/review-record-slot'
import { review_round } from '#scripts/review/review-round'
import { review_stamps } from '#scripts/review/review-stamps'
import { run_handoff_args } from '#scripts/run/handoff/run-handoff-args'
import { run_handoff_wip } from '#scripts/run/handoff/run-handoff-wip'
import { wip_verdict_here } from './wip-verdict-here'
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
const INTERACTION_DUE =
	'this change needs the interaction review and none was attested after the last code brief: run `pnpm josh review:brief --interaction`, its `reviewer` with `review:submit --interaction`, and attest it'
const INTERACTION_FLAG = '--interaction'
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

// The last code brief is of this exact tree, and its review was attested on this branch.
function is_review_standing(tree: GateTree, checkout: ReviewCheckout): boolean {
	const briefed = review_stamps.briefed_stamp.read()

	if (briefed === undefined || !review_attest.is_attested_on(checkout, checkout.root)) return false

	return (
		review_attest.is_briefed_since(briefed.taken_at, checkout.root) &&
		file_map_stamp.describes_base(briefed, tree.base) &&
		file_map_stamp.changed_since(briefed, tree.files).length === 0
	)
}

function review_verdict(
	request: VerdictRequest,
	tree: GateTree,
	checkout: ReviewCheckout,
): VerdictRecord['review'] {
	if (!is_review_standing(tree, checkout)) throw new Error(REVIEW_DUE)

	const round = review_round.current(checkout.root)

	if (request.rounds !== round) throw new Error(`the last review here is round ${round}`)

	const open = wip_verdict_here.open_finding(request.findings)

	if (open !== undefined) throw new Error(open)

	return { rounds: Number(round), findings: request.findings }
}

// A code brief drops the interaction pointer, so an attested one read the tree the code review read.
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

	if (expansion.refusal !== undefined) throw new Error(expansion.refusal)

	return expansion.argv.filter((argument) => argument !== INTERACTION_FLAG)
}

// The interaction review's findings where the change needs the pass (joshuafolkken/kit#9327), else none.
async function interaction_verdict(
	request: VerdictRequest,
	checkout: ReviewCheckout,
): Promise<VerdictRecord['interaction']> {
	if ((await review_interaction.pending()) !== 'missing') return undefined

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
	const review = review_verdict(request, tree, checkout)
	const interaction = await interaction_verdict(request, checkout)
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
async function assert_has_main(head: string): Promise<void> {
	const default_branch = await git_command.get_default_branch()

	await fetch_default(default_branch)

	if (await git_ancestor.is_ancestor(`origin/${default_branch}`, head)) return

	throw new Error(
		`this branch does not contain the latest origin/${default_branch} — merge it in, rerun the related checks, the gate and the review, then record`,
	)
}

async function verified(request: VerdictRequest): Promise<VerdictRecord> {
	const checkout = await review_checkout.read_checkout()

	await assert_at_tip(request.branch, checkout.head)
	const here = await wip_verdict_here.read_identity(request.branch)

	if ('miss' in here) throw new Error(here.miss)

	await assert_has_main(checkout.head)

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
