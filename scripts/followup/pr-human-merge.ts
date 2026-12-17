import { agent_session_role } from '#scripts/agent/agent-session-role'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { read_pull } from '#scripts/gh/git-gh-pr-read'
import { git_closes_keyword } from '#scripts/git/git-closes-keyword'
import { issue_cite } from '#scripts/issue/issue-cite'
import { has_label_name, NEEDS_HUMAN_MERGE_LABEL } from '#scripts/issue/issue-labels'
import { lane_paths } from '#scripts/lane/lane-paths'
import { z } from 'zod'
import { pr_human_merge_spelling, type HumanMergeRequest } from './pr-human-merge-spelling'

// **`josh pr:human-merge <N> --sha <head>` merges a pull request a person read and named.** A
// `needs-human-merge` wait (`followup-human-merge.ts`) ends with the person merging; when they type
// `merge #<N>` as a line of their own prompt, the main line runs this for them
// (`scripts/hooks/person-instruction.ts`). It merges only a kit lane's pull request: one whose Issue
// carries the label and whose head is that Issue's `<N>-lane` branch in this repository, so a
// Dependabot, publish-actions or major bump keeps its person on GitHub. `--sha` is the head the
// person was shown; a head that moved since is refused here, and again by GitHub's `sha` binding.

const USAGE = `usage: josh ${pr_human_merge_spelling.COMMAND} <N> --sha <40-hex head>`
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

function parse_arguments(args: ReadonlyArray<string>): HumanMergeRequest {
	const request = pr_human_merge_spelling.parse(args.join(' '))
	if (request === undefined) throw new Error(USAGE)

	return request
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

function assert_head(pull: LanePull, head_sha: string): void {
	if (pull.state !== OPEN_STATE) throw new Error(`PR ${cite(pull.number)} is not open`)
	if (pull.head.sha === head_sha) return

	throw new Error(`The head of PR ${cite(pull.number)} moved from ${head_sha}; read it again`)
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
	const { pr_number, head_sha } = parse_arguments(args)
	const pull = await read_lane_pull(pr_number)

	assert_head(pull, head_sha)
	await assert_waiting(lane_issue(pull))
	await git_gh_command.pr_merge_number(pull.head.ref, pr_number, head_sha)

	return `Merged PR ${cite(pr_number)} at ${head_sha}`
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
