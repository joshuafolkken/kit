import { agent_session_role } from '#scripts/agent/agent-session-role'
import { git_gh_api_path } from '#scripts/gh/git-gh-api-path'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { read_pull } from '#scripts/gh/git-gh-pr-read'
import { git_closes_keyword } from '#scripts/git/git-closes-keyword'
import { issue_cite } from '#scripts/issue/issue-cite'
import { has_label_name, NEEDS_HUMAN_MERGE_LABEL } from '#scripts/issue/issue-labels'
import { lane_paths } from '#scripts/lane/lane-paths'
import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'
import { pr_human_merge_spelling } from './pr-human-merge-spelling'

// **`josh pr:human-merge <N> --prompted-at <time>` merges a pull request a person named.** A
// `needs-human-merge` wait (`followup-human-merge.ts`) ends with the person merging; when they name
// the pull request in a merge line of their own this turn (a message sent mid-turn included), the main
// line runs this for them (`scripts/hooks/person-instruction.ts`, which checks `--prompted-at` is that
// line's own time). It
// merges only a kit lane's pull request: one whose Issue carries the label and whose head is that
// Issue's `<N>-lane` branch in this repository, so a Dependabot, publish-actions or major bump keeps
// its person on GitHub. The head merged is the one that existed when the person typed the line: the
// branch's last change, as GitHub recorded it (never a commit's own date, which its author writes),
// must be that head and come before the prompt; GitHub's `sha` binding refuses a push after the read.

const USAGE = `usage: josh ${pr_human_merge_spelling.COMMAND} <N> --prompted-at <ISO time>`
// The activity list records whole seconds, so a push in the prompt's own second may be after it.
const ACTIVITY_PRECISION_MS = 1000
const ACTIVITY_SCHEMA = z.array(z.object({ after: z.string(), timestamp: z.string() }))
const OPEN_STATE = 'open'
const REPOSITORY_SCHEMA = z.object({ full_name: z.string().min(1) })
// The fields a lane pull request always carries; a fork whose repository is gone has a null head repo.
const LANE_PULL_SCHEMA = z.object({
	number: z.number(),
	state: z.string(),
	body: z.string(),
	head: z.object({ ref: z.string(), sha: z.string(), repo: REPOSITORY_SCHEMA }),
	base: z.object({ repo: REPOSITORY_SCHEMA }),
})

type LanePull = z.infer<typeof LANE_PULL_SCHEMA>

function parse_arguments(args: ReadonlyArray<string>): { pr_number: number; prompted_ms: number } {
	const request = pr_human_merge_spelling.parse(args.join(' '))
	const prompted_ms = Date.parse(request?.prompted_at ?? '')
	if (request === undefined || Number.isNaN(prompted_ms)) throw new Error(USAGE)

	return { pr_number: request.pr_number, prompted_ms }
}

// A person reads every line this command prints in the terminal.
function cite(number: number | string): string {
	return issue_cite.plain_for('terminal', number)
}

function not_lane(pr_number: number): Error {
	return new Error(`PR ${cite(pr_number)} is not a kit lane pull request`)
}

async function read_lane_pull(pr_number: number): Promise<LanePull> {
	const pull = LANE_PULL_SCHEMA.safeParse(await read_pull(pr_number))
	if (!pull.success) throw not_lane(pr_number)

	return pull.data
}

function assert_open(pull: LanePull): void {
	if (pull.state !== OPEN_STATE) throw new Error(`PR ${cite(pull.number)} is not open`)
}

// The branch's last GitHub-recorded change, as milliseconds and the head it left; `undefined` when
// it cannot be read, which refuses the merge.
async function last_change(
	branch_name: string,
): Promise<{ after: string; at_ms: number } | undefined> {
	try {
		const path = git_gh_api_path.branch_activity_api_path(branch_name)
		const activity = ACTIVITY_SCHEMA.safeParse(
			json_value.parse_or_undefined(await git_gh_exec.exec_gh_api({ path })),
		)
		const latest = activity.data?.[0]

		return latest === undefined
			? undefined
			: { after: latest.after, at_ms: Date.parse(latest.timestamp) }
	} catch {
		return undefined
	}
}

// The head must be the one the branch carried when the person typed the line.
async function assert_head_before(pull: LanePull, prompted_ms: number): Promise<void> {
	const change = await last_change(pull.head.ref)
	const named = `PR ${cite(pull.number)}`

	if (change === undefined || Number.isNaN(change.at_ms)) {
		throw new Error(`Cannot read when the head of ${named} was pushed`)
	}

	if (change.after !== pull.head.sha || change.at_ms + ACTIVITY_PRECISION_MS > prompted_ms) {
		throw new Error(`The head of ${named} moved after the person's line; ask them to type it again`)
	}
}

// The Issue the pull request closes, whose `<N>-lane` branch in this repository must be the head; a
// fork's head carries another repository's name.
function lane_issue(pull: LanePull): string {
	const issue = git_closes_keyword.parse_closes_issue_number(pull.body) ?? ''
	const is_lane = issue !== '' && pull.head.ref === lane_paths.lane_branch(issue)
	if (is_lane && pull.head.repo.full_name === pull.base.repo.full_name) return issue

	throw not_lane(pull.number)
}

async function assert_waiting(issue: string): Promise<void> {
	const labels = await git_gh_issue_write.read_label_names(issue)
	if (labels === undefined) throw new Error(`Cannot read the labels of Issue ${cite(issue)}`)
	if (has_label_name(labels, NEEDS_HUMAN_MERGE_LABEL)) return

	throw new Error(`Issue ${cite(issue)} does not carry ${NEEDS_HUMAN_MERGE_LABEL}`)
}

// A launched session (a lane worker, a scheduler) is a run, and a run never merges its own human wait;
// the consultation hook leaves a worker unscoped, so the command refuses it itself.
function assert_person_session(): void {
	if (!agent_session_role.is_launched()) return

	throw new Error(`josh ${pr_human_merge_spelling.COMMAND} runs only in a person's own session`)
}

async function merge(args: ReadonlyArray<string>): Promise<string> {
	assert_person_session()
	const { pr_number, prompted_ms } = parse_arguments(args)
	const pull = await read_lane_pull(pr_number)

	assert_open(pull)
	await assert_waiting(lane_issue(pull))
	await assert_head_before(pull, prompted_ms)
	await git_gh_command.pr_merge_number(pull.head.ref, pr_number, pull.head.sha)

	return `Merged PR ${cite(pr_number)} at ${pull.head.sha}`
}

// The command's run: the merge line on stdout and 0, or the refusal on stderr and 1.
async function run(args: ReadonlyArray<string>): Promise<number> {
	try {
		console.info(await merge(args))

		return 0
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error))

		return 1
	}
}

const pr_human_merge = { merge, run }

export { pr_human_merge }
