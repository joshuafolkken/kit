import { session_cite } from '#scripts/issue/session-cite'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { bash_triggers } from './bash-triggers'
import { gh_api } from './gh-api'
import { gh_argv } from './gh-argv'
import { git_argv } from './git-argv'
import { issue_comments } from './issue-comments'
import { shell_segments } from './shell-segments'
import { standalone_gh_call } from './standalone-gh-call'

// The `direct-issue-read` row of `delivered-rules.ts` (joshuafolkken/kit#4663). `pnpm josh issue:read`
// is the one read that withholds a comment from an author without write access and marks an untrusted
// body as a report; a `gh api` GET of `…/issues/<N>`, its comments or its timeline, and a
// `gh issue view <N>` that prints the body or the comments, print both whole, so a third party's text
// reaches the run as if it were an instruction. The read is refused and pointed there. It reads the
// argv through `gh-argv.ts`'s cut, so a quoted mention is not a call.
//
// **Only the checkout's own repository**: `issue:read` reads there and nowhere else, and a
// cross-repository read stays the `gh api` pair `issue-read-cli.ts` leaves it (`issue-comments` still
// rewrites it to carry the comments). Own is the `{owner}` placeholder, or the origin spelled out
// (#4703) — read from the git config in-process (`session_cite.session_repo`), so the hook path
// spawns nothing.
//
// **A projection that never names the body is not a read of it** — `--jq '.state'` is a state check —
// the same exemption `issue-comments` makes, shared from there. A `gh issue view --json` projection
// naming the comments is still a read of them.
//
// **It fires on every occurrence**, and before `issue-comments`, whose rewrite would otherwise add the
// unfiltered comments to the same call.
//
// **A standalone `gh issue view <N>` is rewritten rather than refused** (joshuafolkken/kit#7330): the
// line is that one call with no flag but `-R` / `--repo <owner>/<repo>`, so `issue:read` takes every
// argument it carries. The rewrite is `issue:read` itself, so an untrusted comment is still withheld.
// `--comments`, a `cd <dir>;` lead and a `for` loop over literal numbers are rewritten too
// (joshuafolkken/kit#9537). A `--json <fields>` projection and a bare `gh api` GET of
// `…/issues/<N>` or its comments are rewritten too, to `issue:read <N> [--json <fields>]`. Such a call
// is rewritten where it stands as one command of a piped or chained line, or with a closing `2>&1` /
// `2>/dev/null`, the rest of the line kept: what follows it reads `issue:read`'s filtered text. A line
// piping into `jq`, a quote, a URL, a query, the timeline or any other flag keeps the refusal.

const API_SUBCOMMAND = 'api'
const ISSUE_GROUP = 'issue'
const VIEW_ACTION = 'view'
// `gh issue view --web` opens a browser and prints nothing the run reads.
const WEB_FLAGS: ReadonlySet<string> = new Set(['-w', '--web'])
// `gh issue view`'s flags that take a value as the next word, so `--json title,comments <url>` reads
// the URL as the issue, not the projection.
const VIEW_VALUE_TAKING_FLAGS: ReadonlySet<string> = new Set([
	...gh_argv.VALUE_TAKING_FLAGS,
	'--json',
	'-q',
	'--jq',
	'-t',
	'--template',
])
const REPO_EQUALS = '--repo='
const ISSUE_URL = /^https?:\/\/[^/\s]+\/(?<named>[^/\s]+\/[^/\s]+)\/issues\/\d+/u
const OWNER_REPO_PARTS = 2
const QUOTE = `['"]?`
const API_ORIGIN = String.raw`(?:https://api\.github\.com)?/?`
const SEGMENT = String.raw`[^/\s'"?]+`
// One issue's body, its comment listing or its timeline (which carries the comment bodies), the
// number a literal or a shell variable. Anchored on the whole endpoint argument, so
// `…/issues/comments/<id>`, `…/issues/<N>/labels` and the listing are not it.
const NUMBER = String.raw`(?:\d+|\$\{?\w+\}?)`
const ISSUE_READ_PATH = new RegExp(
	String.raw`^${QUOTE}${API_ORIGIN}repos/${SEGMENT}/${SEGMENT}/issues/${NUMBER}(?:/comments|/timeline)?/?(?:\?[^\s'"]*)?${QUOTE}$`,
	'u',
)

function is_own_repository(owner: string, repo: string): boolean {
	if (gh_api.is_owner_placeholder(owner)) return true

	return `${owner}/${repo}`.toLowerCase() === session_cite.session_repo()?.toLowerCase()
}

function is_own_issue_endpoint(endpoint: string): boolean {
	const target = gh_api.repo_target(endpoint)

	if (target === undefined) return false

	return is_own_repository(target.owner, target.repo) && ISSUE_READ_PATH.test(endpoint)
}

function is_body_api_read(call: string): boolean {
	return gh_api.is_gh_api(call) && gh_api.is_read(call) && !issue_comments.projects_away_body(call)
}

function is_api_issue_read(args: ReadonlyArray<string>, call: string): boolean {
	if (!is_body_api_read(call)) return false

	const [subcommand, endpoint = ''] = gh_argv.positional_words(args, gh_argv.API_VALUE_TAKING_FLAGS)

	return subcommand === API_SUBCOMMAND && is_own_issue_endpoint(endpoint)
}

// The `-R` / `--repo` a `gh issue view` names, or `undefined` for the checkout's own.
function repo_flag(args: ReadonlyArray<string>): string | undefined {
	const index = args.findIndex((argument) => gh_argv.VALUE_TAKING_FLAGS.has(argument))

	if (index !== -1) return args[index + 1]

	return args.find((argument) => argument.startsWith(REPO_EQUALS))?.slice(REPO_EQUALS.length)
}

// The repository a `gh issue view` names — an issue given as its URL names its own, ahead of any
// `-R` / `--repo` — or `undefined` for the checkout's own.
function named_repository(args: ReadonlyArray<string>, issue: string): string | undefined {
	return ISSUE_URL.exec(issue)?.groups?.['named'] ?? repo_flag(args)
}

function is_own_view_target(args: ReadonlyArray<string>, issue: string): boolean {
	const named = named_repository(args, issue)

	if (named === undefined) return true

	// `gh` takes `[HOST/]OWNER/REPO`, so the pair is the last two parts, never the host.
	const [owner = '', repo = ''] = named.split('/').slice(-OWNER_REPO_PARTS)

	return is_own_repository(owner, repo)
}

function prints_body_or_comments(call: string): boolean {
	if (issue_comments.fetches_issue_comments(call)) return true

	return !issue_comments.projects_away_body(call)
}

// A `gh issue view` of the checkout's own issue that prints its body or comments to the run.
function is_printed_view(args: ReadonlyArray<string>, issue: string, call: string): boolean {
	if (args.some((argument) => WEB_FLAGS.has(argument))) return false

	return is_own_view_target(args, issue) && prints_body_or_comments(call)
}

function is_issue_view_read(args: ReadonlyArray<string>, call: string): boolean {
	const [group, action, issue = ''] = gh_argv.positional_words(args, VIEW_VALUE_TAKING_FLAGS)

	const is_view = group === ISSUE_GROUP && action === VIEW_ACTION

	return is_view && is_printed_view(args, issue, call)
}

// The `do` that opens a loop body's first command is not part of that command.
const LOOP_DO = /^do\s+/u

function is_issue_read_segment(segment: string): boolean {
	const args = git_argv.arguments_of(segment.replace(LOOP_DO, ''), gh_argv.GH_COMMAND)

	if (args === undefined || gh_argv.is_help_call(args)) return false

	const call = [gh_argv.GH_COMMAND, ...args].join(' ')

	return is_api_issue_read(args, call) || is_issue_view_read(args, call)
}

function is_direct_issue_read(command: string): boolean {
	return gh_argv.has_run_segment(command, is_issue_read_segment)
}

const READ_NAMES: ReadonlySet<string> = new Set(['issue:read', 'run:prep', 'run:entry'])

function is_josh_read(command: string): boolean {
	return shell_segments
		.segments_of(command)
		.some((segment) => shell_segments.is_josh_command(segment, READ_NAMES))
}

function is_any_read(command: string): boolean {
	return is_direct_issue_read(command) || is_josh_read(command)
}

const VIEW_WORDS = ['gh', ISSUE_GROUP, VIEW_ACTION]
const REPO_SPELLING = /^(?:(?:-R|--repo) |--repo=)(?<repo>[\w.-]+\/[\w.-]+)$/u
const ISSUE_READ_COMMAND = 'pnpm josh issue:read'
const REPO_FLAG = '--repo'

// `--comments` only widens what `gh` prints; `issue:read` prints the comments it trusts anyway.
const COMMENTS_FLAG = '--comments'
// `cd <dir>` joined to the call by `;` or `&&`, kept in front of the rewritten read.
const CD_LEAD = /^(?<lead>cd [\w./-]+ ?(?:;|&&) ?)(?<call>.+)$/u
// `for n in 1 2 3; do gh api repos/{owner}/{repo}/issues/$n[/comments]; done` (or the `gh issue view $n`
// spelling), one `issue:read` over the numbers. `is_issue_read_segment` drops the loop's `do`, so the
// body's read is the one the refusal catches.
const VIEW_LOOP =
	/^for (?<name>\w+) in (?<numbers>[1-9]\d*(?: [1-9]\d*)*); do gh (?:issue view |api repos\/\{owner\}\/\{repo\}\/issues\/)\$\{?\k<name>\}?(?:\/comments)?(?<flags>(?: [\w./=-]+)*); done$/u

// The `--json <fields>` projection (or `--json=<fields>`), carried to `issue:read` as it is: that read
// answers each REST field and refuses one it lacks by name (joshuafolkken/kit#9781).
const JSON_SPELLING = /(?:^| )--json[ =](?<fields>[\w,]+)(?= |$)/u
const JSON_FLAG = '--json'

// The `--repo` pair `issue:read` takes for the view's flags: none, or one `<owner>/<repo>`.
function carried_repo(spelled: string): ReadonlyArray<string> | undefined {
	if (spelled === '') return []
	const repo = REPO_SPELLING.exec(spelled)?.groups?.['repo']

	return repo === undefined ? undefined : [REPO_FLAG, repo]
}

// The flags `issue:read` takes for the view's: `--comments` dropped, a `--json` projection and a
// `--repo` carried, `undefined` for anything else.
function carried_flags(flags: string): ReadonlyArray<string> | undefined {
	const joined = flags
		.split(' ')
		.filter((word) => word !== COMMENTS_FLAG)
		.join(' ')
	const fields = JSON_SPELLING.exec(joined)?.groups?.['fields']
	const repo = carried_repo(joined.replace(JSON_SPELLING, '').trim())

	if (repo === undefined) return undefined

	return fields === undefined ? repo : [...repo, JSON_FLAG, fields]
}

function read_of(numbers: ReadonlyArray<string>, flags: string): string | undefined {
	const carried = carried_flags(flags)

	return carried === undefined
		? undefined
		: standalone_gh_call.line_of([ISSUE_READ_COMMAND, ...numbers, ...carried])
}

// `gh api repos/<o>/<r>/issues/<N>[/comments]` and nothing else — no flag, query or quote — which
// `issue:read <N>` prints whole. The repository is the checkout's own: `is_direct_issue_read` refuses
// no other, and a read it does not refuse is never rewritten. The timeline is not `issue:read`'s, so
// it keeps the refusal.
const API_READ =
	/^gh api (?:https:\/\/api\.github\.com)?\/?repos\/[\w.{}-]+\/[\w.{}-]+\/issues\/(?<issue>[1-9]\d*)(?:\/comments)?\/?$/u

function api_read_of(call: string): string | undefined {
	const issue = API_READ.exec(call)?.groups?.['issue']

	return issue === undefined ? undefined : read_of([issue], '')
}

function loop_read_of(call: string): string | undefined {
	const groups = VIEW_LOOP.exec(call)?.groups

	return groups === undefined
		? undefined
		: read_of(String(groups['numbers']).split(' '), String(groups['flags']))
}

function call_read_of(call: string): string | undefined {
	const view = standalone_gh_call.call_of(call, VIEW_WORDS)

	if (view !== undefined) return read_of([view.issue], view.flags)

	return api_read_of(call)
}

// The `cd <dir>;` lead a loop may carry, and the loop after it.
function split_lead(line: string): { lead: string; call: string } {
	const lead = CD_LEAD.exec(line)?.groups?.['lead'] ?? ''

	return { lead, call: line.slice(lead.length) }
}

function loop_rewritten(line: string): string | undefined {
	const { lead, call } = split_lead(line)
	const read = loop_read_of(call)

	return read === undefined ? undefined : `${lead}${read}`
}

// A stderr redirect closing the call, kept behind the rewritten read: it changes nothing it prints.
const STDERR_TAIL = / 2>(?:&1|\/dev\/null)$/u
// `jq` reads a projection's structure, and `issue:read --json` answers REST fields where `gh` answers
// its own, so a line that pipes into it keeps the refusal rather than print something else.
const STRUCTURE_READER = 'jq'

function segment_read_of(segment: string): string | undefined {
	const tail = STDERR_TAIL.exec(segment)?.[0] ?? ''
	const read = call_read_of(segment.slice(0, segment.length - tail.length))

	return read === undefined ? undefined : `${read}${tail}`
}

// Replaced by its text, so the segment has to be the line's one occurrence of it: a copy inside a
// quoted argument would otherwise be the one rewritten.
function is_unique_in(line: string, segment: string): boolean {
	return line.indexOf(segment) === line.lastIndexOf(segment)
}

function is_structure_reader(segment: string): boolean {
	return git_argv.program_of(segment)?.name === STRUCTURE_READER
}

// `rewritten` with this segment of `line` replaced by its `issue:read`, where it has one.
function with_read(rewritten: string, line: string, segment: string): string {
	const read = segment_read_of(segment)

	return read !== undefined && is_unique_in(line, segment)
		? rewritten.replace(segment, () => read)
		: rewritten
}

// Each command of a piped or chained line that is a standalone read becomes `issue:read`, the rest of
// the line kept, so a `| head` or a `; pnpm josh …` after it reads the filtered text.
function segments_rewritten(line: string): string {
	const segments = shell_segments.quote_aware_commands_of(line)
	let rewritten = line

	if (segments.some((segment) => is_structure_reader(segment))) return line

	for (const segment of segments) rewritten = with_read(rewritten, line, segment)

	return rewritten
}

// `pnpm josh issue:read` in place of every refused read on the line — a standalone `gh issue view` or
// `gh api` read, alone or as one command of a piped or chained line, or a `for` loop of numbers —
// else `undefined`. Rewritten only where no direct read is left on the line.
function issue_read_command(command: string): string | undefined {
	const line = command.trim()
	const rewritten = loop_rewritten(line) ?? segments_rewritten(line)

	if (rewritten === line || !is_direct_issue_read(line)) return undefined

	return is_direct_issue_read(rewritten) ? undefined : rewritten
}

function issue_read_input(call: GuardedCall): Record<string, unknown> | undefined {
	return standalone_gh_call.input_of(call, issue_read_command)
}

const ISSUE_READ_NOTE =
	'↻ direct issue read: this issue read ran as `pnpm josh issue:read <N>`, which withholds ' +
	'a comment from an author without write access (`issue-comments.md`).'

const DIRECT_ISSUE_READ_REASON =
	'⛔ direct issue read: pnpm josh issue:read <N>\n' +
	'Run that, not this read of `…/issues/<N>`, its comments or timeline; a ' +
	'`gh issue view <N> --json <fields>` is `pnpm josh issue:read <N> --json <fields>`, which ' +
	'refuses a non-REST field. It withholds an untrusted author’s comment and marks an untrusted body as a report ' +
	'(`issue-comments.md`). ' +
	'**This rule fires on every occurrence, not once per run.**'

const ROW = {
	id: 'direct-issue-read',
	is_trigger: bash_triggers.on_bash_command(is_direct_issue_read),
	reason: DIRECT_ISSUE_READ_REASON,
	decide: (): boolean => true,
	keeps: bash_triggers.on_bash_command(is_josh_read),
	reaches: bash_triggers.on_bash_command(is_any_read),
	rewrite: issue_read_input,
	rewrite_note: ISSUE_READ_NOTE,
	about: {
		title: 'Direct issue read',
		topic: '`issue-comments.md`',
		fires:
			"a `gh api` GET of the checkout's own `repos/<o>/<r>/issues/<N>`, `…/comments` or `…/timeline` (the `{owner}` placeholder or the origin spelled out), or a `gh issue view <N>` of it, with no projection or one naming the body (or, for the view, the comments); it points at `pnpm josh issue:read`. A line that is only `gh issue view <N>` (after a `cd <dir>;`, with `--comments`, `--json <fields>`, at most `-R` / `--repo <owner>/<repo>`), only `gh api repos/<o>/<r>/issues/<N>[/comments]`, or a `for n in <N>…; do gh issue view $n; done` loop, is rewritten to `pnpm josh issue:read <N>… [--json <fields>]`, also where such a call is one command of a piped or chained line with no `jq`; every other form is refused, every occurrence",
		quiet:
			'`pnpm josh issue:read` / `run:prep` / `run:entry`, a `--jq` / `--json` projection without the body or the comments, `gh issue view --web`, or another repository named outright',
	},
}

const direct_issue_read = {
	DIRECT_ISSUE_READ_REASON,
	ISSUE_READ_NOTE,
	ROW,
	is_direct_issue_read,
	issue_read_command,
}

export { direct_issue_read }
