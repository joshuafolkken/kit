import { git_gh_issue_read } from '#scripts/gh/git-gh-issue-read'
import { git_gh_repo } from '#scripts/gh/git-gh-repo'
import { github_issue_url, type IssueUrlTarget } from '#scripts/gh/github-issue-url'
import { git_error } from '#scripts/git/git-error'
import { session_cite } from '#scripts/issue/session-cite'
import { josh_environment_file } from '#scripts/josh/josh-environment-file'
import { cli_flags } from '#scripts/lib/cli-flags'
import { telegram_notify } from './telegram-notify'
import { telegram_test_logic, type CliValues, type ResolvedContext } from './telegram-test-logic'

const REPO_NAME_SEPARATOR = '/'
const ARGV_OFFSET = 2
const FAILURE_EXIT_CODE = 1
const USAGE =
	'Usage: josh notify [--task-type <type>] [--body <text> | --body-file <path>] [--issue-url <url>] [--pr-url <url>] [--issue-title <text>] [--repo-name <name>] [--recommended <text>] [--alternative <text>]... [--reason <human-stop key>]'

// The free-text values a caller writes, often opening with a Markdown `-` bullet.
const FREE_TEXT_FLAGS = ['--body', '--issue-title', '--recommended', '--alternative']

const OPTIONS = {
	'task-type': { type: 'string' },
	'repo-name': { type: 'string' },
	'issue-title': { type: 'string' },
	body: { type: 'string' },
	'body-file': { type: 'string' },
	'issue-url': { type: 'string' },
	'pr-url': { type: 'string' },
	recommended: { type: 'string' },
	alternative: { type: 'string', multiple: true },
	reason: { type: 'string' },
} as const

// `undefined` for a line nobody can read — an unknown flag, or a flag given no value.
function parse_cli_arguments(): CliValues | undefined {
	return cli_flags.values_of(
		cli_flags.attach_values(process.argv.slice(ARGV_OFFSET), FREE_TEXT_FLAGS),
		OPTIONS,
	)
}

// A refused line sends nothing: the notification a misspelled flag would have produced is not the one
// the caller wrote, and the non-zero exit is what tells a workflow it never went out.
function refuse_usage(): void {
	console.error(USAGE)
	process.exitCode = FAILURE_EXIT_CODE
}

function short_name(repo_slug: string | undefined): string | undefined {
	return repo_slug?.split(REPO_NAME_SEPARATOR).at(-1)
}

// The repository this notification is about, as `owner/repo`: the Telegram header shows its short name
// and the `#N` links read the whole.
//
// Not `gh repo view`: it goes through GraphQL and is answered 403 in a cloud session, which would
// lose the header's repository name there. The same fact is already read over REST by
// `git_gh_repo`, whose failure contract is the `undefined` this caller handles, so it is read from
// there rather than from a second
// spawn (`CLAUDE.md` → "No clones"). An exhausted rate limit is thrown there, not answered
// `undefined`; the header name is optional, so it is warned and the notification goes without it.
async function fetch_repo_slug(): Promise<string | undefined> {
	try {
		return await git_gh_repo.repo_get_name_with_owner()
	} catch (error) {
		console.warn(`⚠️  Could not read the repository name, sending without it: ${String(error)}`)

		return undefined
	}
}

// The title is read from the repository the URL names, through the same reader every other
// cross-repository read goes through. Read unqualified, `gh` would answer with the issue of that
// number in the working directory's repository — a different issue with a different title.
//
// A repository the token cannot read answers the same `undefined` as an issue that does not exist,
// and the notification would then go out with no title line at all. Say so, so the gap is visible
// in the console beside the notification it belongs to.
async function fetch_issue_title(target: IssueUrlTarget | undefined): Promise<string | undefined> {
	if (target === undefined) return undefined

	const title = await git_gh_issue_read.issue_get_title(target.issue_number, target.name_with_owner)

	if (title === undefined) {
		console.warn(
			`⚠️  Could not read ${session_cite.issue(target.issue_number, undefined, target.name_with_owner)}.`,
		)
	}

	return title
}

// An explicit `--issue-title` already answers this, and `build_input` prefers it — so reading one
// would spend a `gh` call whose result is discarded, and a repository the token cannot read would
// warn about a notification that is not missing its title.
async function resolve_issue_title(
	values: CliValues,
	target: IssueUrlTarget | undefined,
): Promise<string | undefined> {
	if (telegram_test_logic.has_flag_value(values['issue-title'])) return undefined

	return await fetch_issue_title(target)
}

// Resolution order: an explicit `--repo-name` (applied by `build_input`, which prefers the flag),
// then the repository the `--issue-url` points at, then the one `--pr-url` points at, then the
// working directory. The last step is the backwards-compatible one, and it is reached only when
// there is no URL of either kind to read.
//
// `--issue-url` outranks `--pr-url` because it identifies the issue the title is read from as well
// as the repository. A pull URL answers the repository half only, which is why it is read for
// `repo_name` and not passed to `resolve_issue_title` — otherwise a completion notification carrying
// only a PR link goes out under the working directory's repository while its link points elsewhere.
async function resolve_context(values: CliValues): Promise<ResolvedContext> {
	const target = github_issue_url.parse(values['issue-url'])
	const pull_target = github_issue_url.parse_pull(values['pr-url'])
	// The header shows the short name; the `#N` links need the owner too.
	const repo_slug =
		target?.name_with_owner ?? pull_target?.name_with_owner ?? (await fetch_repo_slug())
	const issue_title = await resolve_issue_title(values, target)

	return { repo_name: short_name(repo_slug), repo_slug, issue_title }
}

// The send behind the command line, for a caller that already holds the values — the `Stop` hook's
// own confirmation (`stop-actions.ts`). It throws as `telegram_notify.send` does.
async function send_values(values: CliValues): Promise<void> {
	const context = await resolve_context(values)

	await telegram_notify.send(telegram_test_logic.build_input({ values, context }))
}

async function main(): Promise<void> {
	josh_environment_file.load_environment_file()
	const values = parse_cli_arguments()

	if (values === undefined) {
		refuse_usage()

		return
	}

	await send_values(values)
}

// **A notification nobody received must not read as success**. This command
// *is* the notification, so a failed send is its result and the exit code has to say so — the state
// that Issue measured was three lost messages, each printing a warning and exiting 0.
//
// `git_error.handle` is what every other script in this directory ends with: it prints the message
// and exits non-zero. Both the message and the `cause` whose text `handle` also prints reach it
// already free of the bot token and the chat id — `telegram_notify` redacts each before throwing.
//
// The `josh notify` entry is `telegram-test-main.ts`, kept apart because other modules import this one
// (joshuafolkken/kit#4186).
async function run_cli(): Promise<void> {
	try {
		await main()
	} catch (error) {
		git_error.handle(error)
	}
}

const telegram_test = { fetch_repo_slug, fetch_issue_title, resolve_context, run_cli, send_values }

export { telegram_test }
