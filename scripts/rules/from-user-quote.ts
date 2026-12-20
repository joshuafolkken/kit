import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { HookContext } from '#scripts/hooks/hook-context'
import { cli_body } from '#scripts/josh/cli-body'
import type { GuardRun } from '#scripts/josh/hook-decision'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { time_shell } from '#scripts/time-runtime/time-shell'
import { bash_triggers } from './bash-triggers'
import type { DeliveredRule } from './delivered-rules'
import { git_argv } from './git-argv'
import { last_prompt } from './last-prompt'
import { shell_segments } from './shell-segments'
import { unasked_filing } from './unasked-filing'

// The `from-user-quote` row (joshuafolkken/kit#9845). `issue:comment --from-user` posts a comment the
// run holding the Issue reads as the person's own instruction, so its body must carry the person's
// words, not the session's paraphrase of them: a consultation main line posted one that paraphrased.
// The body has to quote — 「…」, 『…』, “…”, "…" or a `> ` line — at least one span the person wrote in
// a prompt of this session. An unattended run relays no person and is never gated.
//
// **Unknown passes**: a body the hook cannot read (a missing file, stdin), or no match in a transcript
// longer than `last_prompt.session_reach` reads, lets the comment through, as `unasked-filing` does.

const COMMENT_NAMES: ReadonlySet<string> = new Set(['issue:comment'])
const FROM_USER_FLAG = '--from-user'
const BODY_FLAG = '--body'
const BODY_FILE_FLAG = '--body-file'
const OUTER_QUOTES = /^(["'])([\s\S]*)\1$/u
const QUOTE_SPANS: ReadonlyArray<RegExp> = [
	/「([^「」]+)」/gu,
	/『([^『』]+)』/gu,
	/“([^“”]+)”/gu,
	/"([^"\n]+)"/gu,
	/^[ \t]*>(.+)$/gmu,
]
const SPACES = /\s+/gu
const MIN_SPAN_LENGTH = 3

const REASON =
	'⛔ from-user quote: `issue:comment --from-user` relays the person’s own instruction, and its body ' +
	'quotes none of their words from this session. Quote what they wrote verbatim (「…」 or a `> ` line), ' +
	'then add your context outside the quote; a paraphrase posts without `--from-user`. Fires on every ' +
	'occurrence (`prompts/collaboration-workflow/shell-body.md`).'

function unquoted(word: string): string {
	return word.replace(OUTER_QUOTES, '$2')
}

// The `issue:comment --from-user` call's words after the command name, or `undefined` for any other.
function from_user_words(segment: string): ReadonlyArray<string> | undefined {
	if (!shell_segments.is_josh_command(segment, COMMENT_NAMES)) return undefined
	const words = git_argv.words_of(segment)

	return words.includes(FROM_USER_FLAG) ? words.map((word) => unquoted(word)) : undefined
}

function from_user_call(command: string): ReadonlyArray<string> | undefined {
	return shell_segments
		.segments_of(command)
		.map((segment) => from_user_words(segment))
		.find((words) => words !== undefined)
}

function is_from_user(command: string): boolean {
	return from_user_call(command) !== undefined
}

function is_relayed_comment(call: GuardedCall, context: HookContext): boolean {
	if (!bash_triggers.on_bash_command(is_from_user)(call)) return false

	return !unasked_filing.is_unattended(context)
}

// The value of `--flag <v>` or `--flag=<v>`.
function flag_value(words: ReadonlyArray<string>, flag: string): string | undefined {
	const joined = words.find((word) => word.startsWith(`${flag}=`))
	if (joined !== undefined) return joined.slice(flag.length + 1)
	const at = words.indexOf(flag)

	return at === -1 ? undefined : words[at + 1]
}

function read_body_file(file: string, cwd: string): string | undefined {
	try {
		return readFileSync(path.resolve(cwd, file), 'utf8')
	} catch {
		return undefined
	}
}

// The comment body the call posts, or `undefined` when it cannot be read here. An inline `--body`
// is judged after the `\n` expansion `issue:comment` applies before posting, so a `> ` line
// written there starts a line; a body file is posted as written and is not expanded.
function body_of(words: ReadonlyArray<string>, cwd: string): string | undefined {
	const file = flag_value(words, BODY_FILE_FLAG)
	if (file !== undefined) return read_body_file(file, cwd)

	const inline = flag_value(words, BODY_FLAG)

	return inline === undefined ? undefined : cli_body.expand_escaped_newlines(inline)
}

function normalized(text: string): string {
	return text.replaceAll(SPACES, ' ').trim()
}

function quoted_spans(body: string): ReadonlyArray<string> {
	return QUOTE_SPANS.flatMap((pattern) =>
		[...body.matchAll(pattern)].map((match) => normalized(match[1] ?? '')),
	).filter((span) => span !== '')
}

// The body quotes at least one span the person wrote in a prompt the read covers — a span of
// `MIN_SPAN_LENGTH` characters or more, since a one-character particle occurs in any prompt.
function quotes_person(body: string, prompts: ReadonlyArray<string>): boolean {
	const spoken = prompts.map((prompt) => normalized(prompt))

	return quoted_spans(body)
		.filter((span) => span.length >= MIN_SPAN_LENGTH)
		.some((span) => spoken.some((prompt) => prompt.includes(span)))
}

function is_quoted(tail: string, call: GuardedCall, run: GuardRun): boolean {
	const words = from_user_call(time_shell.bash_command(call.input))
	const body = words === undefined ? undefined : body_of(words, run.context.cwd)
	if (body === undefined) return true
	const prompts = last_prompt.person_prompts(last_prompt.session_reach(tail, run.transcript))

	return quotes_person(body, prompts) || last_prompt.is_beyond_reach(run.transcript)
}

const ROW: DeliveredRule = {
	id: 'from-user-quote',
	is_trigger: is_relayed_comment,
	reason: REASON,
	already_satisfied: is_quoted,
	decide: (): boolean => true,
	about: {
		title: 'From-user comment quotes the person',
		brief:
			'`issue:comment --from-user` quoting none of the person’s words → quote them verbatim in 「…」 or a `> ` line',
		topic: '`prompts/collaboration-workflow/shell-body.md`',
		fires:
			'an interactive session’s `pnpm josh issue:comment … --from-user` whose body quotes (「…」, 『…』, “…”, "…", a `> ` line) no span of the person’s prompts this session. Every occurrence',
		quiet:
			'an unattended run, a comment without `--from-user`, a body the hook cannot read, or a transcript longer than the read with no match',
	},
}

const from_user_quote = { ROW, quoted_spans }

export { from_user_quote }
