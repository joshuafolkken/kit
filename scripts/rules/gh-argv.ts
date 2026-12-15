import { gh_api } from './gh-api'
import { git_argv } from './git-argv'
import { shell_segments } from './shell-segments'

// The argv cut the `gh`-reading rows share (`direct-issue-read`, `direct-issue-comment`,
// `credential-body`, `egress`, `pr-merge`, `repo-admin`, `gh-repo-selector`) and the
// `no-direct-pr-create` behavior assertion: the positional words of a `gh` call, its help spelling,
// and the quote-aware segment cut that keeps a quoted mention from reading as a call.

const GH_COMMAND = 'gh'
const FLAG_PREFIX = '-'
const HELP_FLAGS: ReadonlySet<string> = new Set(['-h', '--help'])
// The repository selector gh accepts before a group or between a group and its action; with no `=`
// it swallows the next word, so that word is not read as the group or the action.
const VALUE_TAKING_FLAGS: ReadonlySet<string> = new Set(['-R', '--repo'])
// `gh api`'s own flags that take a value as the next word — `gh-api.ts` owns the list.
const { API_VALUE_TAKING_FLAGS } = gh_api

// The words that are neither a flag nor a value-taking flag's value, so `gh -R o/r pr create` and
// `gh pr --repo o/r create` reach the same `pr` / `create` pair as the bare spelling.
function positional_words(
	args: ReadonlyArray<string>,
	value_taking_flags: ReadonlySet<string>,
): Array<string> {
	return args.filter((argument, index) => {
		if (argument.startsWith(FLAG_PREFIX)) return false

		return !value_taking_flags.has(args[index - 1] ?? '')
	})
}

// A help call prints the usage and runs nothing. A help flag right after another flag may be that
// flag's value (`--title -h`), so it is not read as one — a boolean flag before it errs toward a match.
function is_help_call(args: ReadonlyArray<string>): boolean {
	return args.some(
		(argument, index) =>
			HELP_FLAGS.has(argument) && !(args[index - 1] ?? '').startsWith(FLAG_PREFIX),
	)
}

// Quoted text the shell still runs: a command substitution, or the string `sh -c` (its `-c` alone or
// in a cluster such as `-lc`, after any other flags), `ssh` or `eval` executes. `ssh` and `eval` count
// only as the segment's program, so `grep -E "ssh|gh pr create"` stays one quoted pattern.
const RUNS_QUOTED_TEXT = /\$\(|`/u
const QUOTED_TEXT_RUNNERS: ReadonlySet<string> = new Set(['ssh', 'eval'])
const SHELL_DASH_C = /\b(?:ba|da|k|z)?sh\s+(?:-\S+\s+)*-[A-Za-z]*c\b/u
// A `#` comment hides its apostrophe from the shell but not from the quote pairing, so a multi-line
// segment holding one may be lines the pairing joined (`# don't` … `'`) rather than one quoted span.
const COMMENT_MARKER = /(?:^|\s)#/mu
const LINE_BREAK = '\n'

function is_run_by_shell(segment: string): boolean {
	if (RUNS_QUOTED_TEXT.test(segment) || SHELL_DASH_C.test(segment)) return true

	return QUOTED_TEXT_RUNNERS.has(git_argv.program_of(segment)?.name ?? '')
}

function is_runs_quoted_text(segment: string): boolean {
	if (is_run_by_shell(segment)) return true

	return segment.includes(LINE_BREAK) && COMMENT_MARKER.test(segment)
}

// A segment whose quotes still run keeps the plain cut, so `bash -c 'git push && gh pr create --fill'`
// still yields its `gh` call.
function judged_segments(segment: string): Array<string> {
	return is_runs_quoted_text(segment) ? shell_segments.commands_of(segment) : [segment]
}

// The cut is quote-aware, so `grep -E "a|gh pr create|b"` stays one `grep` call rather than yielding
// a `gh pr create` segment from inside its pattern (joshuafolkken/kit#4091).
function has_run_segment(command: string, is_match: (segment: string) => boolean): boolean {
	return shell_segments
		.quote_aware_commands_of(command)
		.flatMap((segment) => judged_segments(segment))
		.some((segment) => is_match(segment))
}

const gh_argv = {
	API_VALUE_TAKING_FLAGS,
	GH_COMMAND,
	VALUE_TAKING_FLAGS,
	has_run_segment,
	is_help_call,
	positional_words,
}

export { gh_argv }
