import { gh_api } from '#scripts/rules/gh-api'
import { gh_argv } from '#scripts/rules/gh-argv'
import { git_argv } from '#scripts/rules/git-argv'

// The matcher behind the `no-direct-pr-create` behavior assertion: a PR opened outside `pnpm josh pr`
// skips `build_body`, which writes the `closes #N` line — so the Issue stays open after the merge.
// It reads the argv through `git-argv.ts`'s wrapper cut, so `env gh pr create` is seen too.
// `pnpm josh pr` itself is never matched: its first word after the wrapper is `pnpm`, and the `gh api`
// call it makes runs inside the script, not as a `Bash` command.

const PR_GROUP = 'pr'
// `new` is gh's own alias for `pr create`.
const PR_CREATE_ACTIONS: ReadonlySet<string> = new Set(['create', 'new'])
const API_SUBCOMMAND = 'api'
// The pull-request collection itself — a write there opens a PR. Anchored on the whole endpoint
// argument, so `…/pulls/5/comments` is not read as the collection. A full API URL names the same
// endpoint.
const PULLS_PATH =
	/^['"]?(?:https:\/\/api\.github\.com)?\/?repos\/[^/\s'"]+\/[^/\s'"]+\/pulls\/?['"]?$/u

// Only the endpoint — the first positional word after `api` — is tested, so a field value that
// happens to spell the collection path (`-f body='… repos/o/r/pulls'`) is not read as the target.
function is_pr_create_api_call(args: ReadonlyArray<string>): boolean {
	const call = [gh_argv.GH_COMMAND, ...args].join(' ')

	if (!gh_api.is_gh_api(call) || !gh_api.is_write(call)) return false

	const [subcommand, endpoint = ''] = gh_argv.positional_words(args, gh_argv.API_VALUE_TAKING_FLAGS)

	return subcommand === API_SUBCOMMAND && PULLS_PATH.test(endpoint)
}

function is_pr_create_cli_call(args: ReadonlyArray<string>): boolean {
	const [group, action = ''] = gh_argv.positional_words(args, gh_argv.VALUE_TAKING_FLAGS)

	return group === PR_GROUP && PR_CREATE_ACTIONS.has(action)
}

function is_pr_create_segment(segment: string): boolean {
	const args = git_argv.arguments_of(segment, gh_argv.GH_COMMAND)

	if (args === undefined || gh_argv.is_help_call(args)) return false

	return is_pr_create_cli_call(args) || is_pr_create_api_call(args)
}

function is_direct_pr_create(command: string): boolean {
	return gh_argv.has_run_segment(command, is_pr_create_segment)
}

const pr_create_call = { is_direct_pr_create }

export { pr_create_call }
