import { git_gh_api_path } from '#scripts/gh/git-gh-api-path'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { require_pr_number } from '#scripts/gh/git-gh-pr-read'
import { git_ancestor } from '#scripts/git/git-ancestor'
import { git_closes_keyword } from '#scripts/git/git-closes-keyword'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { main_merge } from '#scripts/git/main-merge'
import { issue_body_adopt_branch } from '#scripts/issue/issue-body-adopt-branch'
import { REPOSITORY_LABELS } from '#scripts/issue/issue-label-definitions'
import { NEEDS_HUMAN_MERGE_LABEL } from '#scripts/issue/issue-labels'
import { lane_paths } from '#scripts/lane/lane-paths'
import { json_value } from '#scripts/lib/json-value'
import { run_ship_behind_default } from '#scripts/run/ship/run-ship-behind-default'
import { z } from 'zod'

const WORKFLOW_PREFIX = '.github/workflows/'
const HEAD_CHANGED = 'The pull request head changed; rerun followup'
const CAUGHT_UP =
	'The default branch moved since the last CI; merged it once and pushed — rerun followup once the new head is green'
// The person merges on GitHub. A kit lane pull request may also be named in a merge line of their
// own prompt, which lets their main session run `josh pr:human-merge` — it refuses any other head
// (`pr-human-merge.ts`).
const GITHUB_MERGE = 'Read the diff on GitHub and merge the pull request there.'
const RERUN_FIRST =
	'If the default branch moves before you merge, rerun `pnpm josh followup` first.'
const LANE_MERGE_GUIDE = [
	'Read the diff on GitHub and merge the pull request there, or type `<N> マージして` (or `merge <N>`) with its number as a line of your prompt for the session to merge it.',
	RERUN_FIRST,
	'Session: when the person’s own line in this turn already says `<N> マージして` (or `merge <N>`), run `pnpm josh pr:human-merge <N>` — do not ask for the line again.',
].join('\n')
const GITHUB_MERGE_GUIDE = [GITHUB_MERGE, RERUN_FIRST].join('\n')
// `--no-relative` keeps every path root-relative whatever the `diff.relative` setting or cwd.
const DIFF_NAMES = ['diff', '--name-only', '--no-renames', '--no-relative', '-z']
const PULL_SCHEMA = z.object({
	base: z.object({ sha: z.string().min(1) }),
	head: z.object({ sha: z.string().min(1) }),
})

interface ComparisonCommits {
	base: string
	head: string
}

class HumanMergeRequiredError extends Error {
	override name = 'HumanMergeRequiredError'
}

function touches_workflow(paths: Array<string>): boolean {
	return paths.some((path) => path.startsWith(WORKFLOW_PREFIX))
}

async function comparison_commits(
	branch: string,
	expected_head: string | undefined,
): Promise<ComparisonCommits> {
	const number = await require_pr_number(branch)
	const pull_raw = await git_gh_exec.exec_gh_api({
		path: git_gh_api_path.pull_api_path(String(number)),
	})
	const pull = json_value.parse_with(pull_raw, PULL_SCHEMA)

	if (pull === undefined) throw new Error('Cannot read the pull request comparison commits')

	if (expected_head !== undefined && pull.head.sha !== expected_head) {
		throw new Error(HEAD_CHANGED)
	}

	return { base: pull.base.sha, head: pull.head.sha }
}

// GitHub's comparison listing stops at 300 files, so the complete listing comes from local git;
// `--no-renames` lists both sides of a rename, and a failed fetch or diff throws.
async function read_paths(
	branch: string,
	expected_head: string | undefined,
): Promise<{ paths: Array<string>; head: string }> {
	const { base, head } = await comparison_commits(branch, expected_head)

	await git_spawn.read_remote(['fetch', '--no-tags', 'origin', base, head])
	const raw = await git_spawn.read([...DIFF_NAMES, `${base}...${head}`])

	return { paths: raw.split('\0').filter((path) => path !== ''), head }
}

// joshuafolkken/kit#9148: a PR whose head lacks the commit the Issue's adopt-branch row names is refused,
// and so is one whose Issue body cannot be read or carries a malformed row.
async function assert_adopted(issue: string | undefined, head: string): Promise<void> {
	if (issue === undefined) return
	const present = await issue_body_adopt_branch.read_issue(issue)

	if (present.kind === 'malformed') throw new Error(`adopt-branch row: ${present.note}`)

	if (present.kind === 'none' || (await git_ancestor.is_ancestor(present.row.sha, head))) return
	const { sha, branch } = present.row

	throw new Error(
		`PR lacks the adopted wip commit ${sha} (${branch}); merge the branch into the lane first`,
	)
}

// Returns the Issue it labeled: the one passed, else the one the pull request closes.
async function mark_waiting(branch: string, issue: string | undefined): Promise<string> {
	const number =
		issue ?? git_closes_keyword.parse_closes_issue_number(await git_gh_command.pr_get_body(branch))
	if (number === undefined) throw new Error('The workflow pull request must identify its Issue')
	const definition = REPOSITORY_LABELS.find((label) => label.name === NEEDS_HUMAN_MERGE_LABEL)

	if (definition === undefined) throw new Error('The human merge label definition is missing')
	await git_gh_command.label_ensure(definition)

	if (!(await git_gh_command.issue_add_label(number, NEEDS_HUMAN_MERGE_LABEL))) {
		throw new Error('Could not label the Issue waiting for a human merge')
	}

	return number
}

async function assert_head(branch: string, expected_head: string | undefined): Promise<void> {
	if (expected_head === undefined) return
	const state = await git_gh_command.pr_get_merge_state(branch)

	if (state?.head_sha !== expected_head) {
		throw new Error(HEAD_CHANGED)
	}
}

async function merge_default_once(): Promise<boolean> {
	const outcome = await main_merge.merge()

	if (outcome.kind === 'merged') return true
	if (outcome.kind === 'conflict') await git_spawn.read(['merge', '--abort'])

	return false
}

// joshuafolkken/kit#9829: a human merge lands hours after the last CI, so the merge-ref result
// joshuafolkken/kit#7058 relies on goes stale. Before the wait only — never after the person reads the
// diff — a default branch that moved is merged once and pushed, and the person reads only the new head,
// whose CI the rerun's `assert_head` checks. No loop: a later move waits for the next rerun. A local
// HEAD other than the checked PR head, a refused merge or a conflict leaves the wait as before.
async function catch_up(head: string): Promise<boolean> {
	if (
		(await git_command.head_commit()) !== head ||
		!(await run_ship_behind_default.is_merge_ahead()) ||
		!(await merge_default_once())
	) {
		return false
	}

	await git_command.push()

	return true
}

// Only a kit lane head (`<N>-lane` for the Issue it closes) can be merged by the person's line.
function merge_guide(branch: string, issue: string): string {
	return branch === lane_paths.lane_branch(issue) ? LANE_MERGE_GUIDE : GITHUB_MERGE_GUIDE
}

// Compare immutable commits so a head moving away and back cannot substitute another diff.
async function assert_allowed(
	branch: string,
	issue: string | undefined,
	expected_head?: string,
): Promise<void> {
	const { paths, head } = await read_paths(branch, expected_head)

	await assert_head(branch, expected_head)
	await assert_adopted(issue, head)
	if (!touches_workflow(paths)) return
	if (await catch_up(head)) throw new Error(CAUGHT_UP)
	const url = await git_gh_command.pr_get_url(branch)

	if (url === undefined) throw new Error('Could not read the workflow pull request URL')
	const waiting = await mark_waiting(branch, issue)
	throw new HumanMergeRequiredError(
		`Human merge required: ${url} (head ${head})\n${merge_guide(branch, waiting)}`,
	)
}

const followup_human_merge = { assert_allowed }

export { followup_human_merge, HumanMergeRequiredError }
