import { cost_blocks } from '#scripts/cost-runtime/cost-blocks'
import { json_value } from '#scripts/lib/json-value'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { time_shell } from '#scripts/time-runtime/time-shell'
import { shell_segments } from './shell-segments'

// The rule delivered at the call that pipes a verification command.
//
// **A pipeline exits with its last command's status.** `pnpm josh gate 2>&1 | tail -40` therefore
// answers success on a gate that printed `✗ verification gate failed`, and the failure that was
// caught was caught by a child reading the output rather than by anything the shell reported. The
// defect is not in `josh gate`, which returns non-zero correctly — it is in how the call is written,
// and a call is composed fresh every turn.
//
// **Delivered rather than written down, and the count is what decided that.** A survey of every
// document, prompt and skill in this repository found exactly one piped verification example, and it
// was the repository's own explanation of this bug — so there were no examples to rewrite, and the
// pipe is invented each time rather than copied. The other candidate, a calling convention, had
// already been rejected in writing by `tools/time/time-reported-failure.ts`: a convention is obeyed
// or it is not. `prompts/collaboration-workflow/output-bounds.md` is the single source for the rule.
//
// It lives beside the enumeration rather than inside it because `delivered-rules.ts` is the list —
// one row per rule — and a row's predicate and refusal text are that rule's own.

// The josh subcommands whose result means pass or fail — the whole reach of the rule, and no more.
// **The read-only answers are absent deliberately.** `latest:scope`, `review:level`,
// `review:brief` and `issue:state` print an answer rather than a verdict, and `git log | head` or
// `gh issue list | head` are not josh calls at all — narrowing a listing is the ordinary way to read
// one. A trigger wide enough to reach those would refuse on the commonest shape in the transcript,
// and the enumeration's own rule is that a hook firing on the wrong turn is worse than no hook.
//
// **Two more kinds are out, and for reasons rather than by omission.** `pre-commit-type-check` is
// run by lefthook rather than typed by anyone, so no call of its is ever
// composed here; and `e2e:retry-check` *reports* whether the preview server crashed rather than
// passing or failing on it, which puts it with the answers above.
//
// **`eval` is in, even though its verdict is the last line rather than the exit code.** Piping it to
// `tail -1` does keep that line — and throws away the scenario rows the same rule requires next, since
// a `blocked` verdict has to be attributed before it blocks a merge and a red scenario may predate the
// change. The Issue that filed this rule names `eval` for that reason.
const VERIFICATION_COMMANDS: ReadonlySet<string> = new Set([
	'check',
	'check:related',
	'cspell',
	'cspell:dot',
	'eval',
	'gate',
	'lint',
	'lint:eslint',
	'lint:prettier',
	'lint:related',
	'overrides',
	'ranges',
	// The chained runs whose exit code is their checks' verdict.
	'run:chain',
	// The handoff whose exit code is the filing verdict (`waited_exit` in `run-handoff-cli.ts`).
	'run:handoff',
	'test',
	'test:e2e',
	'test:related',
	'test:unit',
	'wip:finish',
])

// **The canonical name of each check, and both spellings still match**: `pnpm josh ga | tail` masks a
// gate exactly as the long spelling does, and the alias is expanded where the command is read rather
// than by widening this set with every alias standing for one of its names. The suite names `pnpm josh ga` for that reason: an
// expansion that regressed would show up here rather than as a guard that quietly stopped firing.
// `josh wait --result` replays a bounded check's log and exit code (joshuafolkken/kit#8708), so it
// carries that check's verdict; its other targets answer done or pending and stay out.
const WAIT_COMMANDS: ReadonlySet<string> = new Set(['wait'])
const RESULT_FLAG = /\s--result(?:\s|=)/u

function is_bounded_check_result(segment: string): boolean {
	return shell_segments.is_josh_command(segment, WAIT_COMMANDS) && RESULT_FLAG.test(segment)
}

function is_verification_command(segment: string): boolean {
	return (
		shell_segments.is_josh_command(segment, VERIFICATION_COMMANDS) ||
		is_bounded_check_result(segment)
	)
}

// A pipeline reports its last command's status, so a check in any earlier segment has its verdict
// thrown away. `time_shell.discarded_commands` is what decides which segments those are — the shell
// reading is one rule kept in one place, not a second parser written here. It also decides the two
// forms this rule stands down on: a pipeline under `set -o pipefail`, which carries the check's
// status, and a command chain quoted inside a body, which is text rather than a call.
function is_masked_verification(command: string): boolean {
	return time_shell.discarded_commands(command).some((segment) => is_verification_command(segment))
}

// The masking and the ways out of it, in the shape a refusal can carry; the boundary is the topic file's. **The way
// out travels with the refusal rather than being named**, because a delivery saying only "do not pipe
// it" leaves the caller with the same long output and no sanctioned way to read it, which is what put
// the pipe there in the first place.
const PIPED_VERIFICATION_REASON =
	"⛔ piped verification: a pipeline exits with its last command's status, so `pnpm josh gate | " +
	'tail` reports success on a gate that failed. Reissue this call with no pipe (josh prints its ' +
	'verdict last), or redirect it to a file and read ranges from that file, or prefix ' +
	'`set -o pipefail`; read the verdict line, never the exit code alone ' +
	'(`prompts/collaboration-workflow/output-bounds.md`).'

// Every command position on the line: the chain cut `shell_segments` makes, each piece of a pipeline
// inside it taken on its own.
//
// **The quoted spans are blanked first, exactly as `time_shell.discarded_commands` blanks them.** A
// command chain quoted inside a body is text rather than a call, and this repository's issue bodies
// quote them constantly — without the blanking the two halves disagree, and
// `gh issue comment 1 --body "… | pnpm josh gate | …"` reads as a check whose verdict survived.
function pipelines_of(command: string): Array<Array<string>> {
	return shell_segments
		.segments_of(time_shell.unquoted(command))
		.map((segment) => segment.split('|').map((piece) => piece.trim()))
}

// The filters behind each check on the line — what a refusal is named by (`piped-verification-shapes.ts`).
function check_filters(command: string): Array<string> {
	return pipelines_of(command).flatMap(([head = '', ...filters]) =>
		is_verification_command(head) ? filters : [],
	)
}

function command_pieces(command: string): Array<string> {
	return pipelines_of(command).flat()
}

// **The occasion this rule governs: a check whose result means pass or fail, run at all**.
// The trigger fires only on the masked spelling, so a run that never piped
// one would drop out of the reading entirely and the rate would be taken over runs that masked at
// least once.
function runs_verification(command: string): boolean {
	return command_pieces(command).some((piece) => is_verification_command(piece))
}

// **Keeping the rule is running that check with its verdict intact** — no pipe, the last position in
// one, or `set -o pipefail` in front. Judged over the whole command, so a line that masks one check
// while running another unmasked is not credited for the half it got right.
function keeps_verdict_intact(command: string): boolean {
	return runs_verification(command) && !is_masked_verification(command)
}

// **The commonest masking is rewritten rather than refused**. Almost every
// refusal was a check narrowed with `| tail` or `| grep`, and the refusal cost a round trip to arrive at
// the call `set -o pipefail;` in front would have made. Prefixed, the pipeline carries the check's
// status, which is the rule's whole outcome — so the hook runs that call instead.
//
// **Only a filter that reads its input to the end qualifies.** One that exits early — `head`, or a
// `grep` stopping at its first match — closes the pipe on a check still writing, and under `pipefail` the
// check's SIGPIPE turns a passing run into exit 141; `head` also cuts the verdict line josh prints last.
// `cut`, `sort`, `uniq` and `wc` read to the end as well, and a `grep … | cut -c1-250` narrowing was the
// commonest masking still refused after #3875 (joshuafolkken/kit#3920). `tee` passes every line on, and an
// `awk` or `sed` script reads to the end where it can neither exit nor reach past the pipe — read on the
// typed piece, since the script is quoted: an `awk` program with no `exit`, `nextfile`, `system`, `getline` or `|`,
// and a `sed` script of `p`, `d` and `s///` alone (joshuafolkken/kit#5266). A quoted `<`, `>` or `&`
// still refuses below: inside `awk` a `>` may be `print > "f"`, which no reading here tells from a
// comparison.
//
// **Each masked check is wrapped on its own, and the rest of the line runs as typed.** Most of the
// refusals left after #3570 were a check chained beside other work — `vitest …; pnpm josh lint:related
// | tail -5; git status` — so the check's own pipeline becomes `(set -o pipefail; …)` and nothing else
// on the line is put under a `pipefail` it was not written for (joshuafolkken/kit#3875). The envelope
// carries no permission decision (`hook_decision.flow_rewrite_envelope`), so whatever else the line runs
// meets its own permission prompt exactly as the typed call would have.
//
// **The check's own pipeline is read for what the cut cannot see.** `parts_of` does not split on a lone
// `&`, so `| tail & curl …`, `| tail > ~/.zshrc` and `| tail -n $(cmd)` look like a filter after a check.
// Any `&`, redirection, backtick or `$(` there beyond the check's own `2>&1` leaves the line to the
// refusal, as does a heredoc anywhere on it, whose body lines the cut would read as commands. An
// unquoted `(` or `)` does too: the cut splits inside a group, so `(cd x && pnpm josh lint) | tail` would
// wrap the inner check and leave the group's own pipe without `pipefail`.
const PIPEFAIL_OPEN = '(set -o pipefail; '
const PIPEFAIL_CLOSE = ')'
const COMMENT_START = /(?:^|\s)#/u
const FULL_READING_FILTER = /^(?:tail|grep|cut|sort|uniq|wc|tee)(?=\s|$)/u
const EARLY_EXIT_GREP =
	/^grep\b.*\s(?:-[a-zA-Z]*[lLmq]|--(?:quiet|silent|max-count|files-with(?:out)?-match))/u
const AWK_PROGRAM = /^awk\s+(?:-F\s*\S+\s+)?'[^']*'$/u
const AWK_EARLY_EXIT = /\b(?:exit|nextfile|system|getline)\b|\|/u
const SED_TEXT = String.raw`(?:[^/\\']|\\.)*`
const SED_ADDRESS = String.raw`(?:\d+|\$|/${SED_TEXT}/)`
const SED_COMMAND = String.raw`(?:${SED_ADDRESS}(?:,${SED_ADDRESS})?)?!?(?:p|d|s/${SED_TEXT}/${SED_TEXT}/[gip\d]*)`
const SED_PROGRAM = new RegExp(
	String.raw`^sed\s+(?:-[nEr]+\s+)*'${SED_COMMAND}(?:;\s*${SED_COMMAND})*'$`,
	'u',
)

const ALLOWED_OPERATORS = /2>&1|&&/gu
const SIDE_EFFECT_SYNTAX = /[&<>`]|\$\(/u
const GROUP_SYNTAX = /[()]/u

const PIPEFAIL_NOTE =
	'↻ piped verification: the josh check was piped, so its pipeline was wrapped in ' +
	"`(set -o pipefail; …)` to carry the check's status, and the rest of the line ran as typed. Read " +
	'the printed verdict, never the exit code alone — `prompts/collaboration-workflow/output-bounds.md`.'

function is_full_reading_script(typed: string): boolean {
	if (AWK_PROGRAM.test(typed)) return !AWK_EARLY_EXIT.test(typed)

	return SED_PROGRAM.test(typed)
}

// A filter's name and flags are read on the blanked piece, its quoted script on the typed one.
function reads_to_the_end(piece: string, typed: string): boolean {
	if (FULL_READING_FILTER.test(piece)) return !EARLY_EXIT_GREP.test(piece)

	return is_full_reading_script(typed)
}

// The typed text at the offsets of the blanked pieces, each `gap` characters apart — the blanked line
// keeps every offset, so a cut found there is the same cut in the typed one.
function typed_slices(raw: string, pieces: ReadonlyArray<string>, gap: number): Array<string> {
	const offset = { at: 0 }

	return pieces.map((piece) => {
		const typed = raw.slice(offset.at, offset.at + piece.length)

		offset.at += piece.length + gap

		return typed
	})
}

function is_filtered_check(pieces: ReadonlyArray<string>, typed: ReadonlyArray<string>): boolean {
	const [head = '', ...filters] = pieces.map((piece) => piece.trim())

	return (
		is_verification_command(head) &&
		filters.every((piece, index) => reads_to_the_end(piece, typed[index + 1]?.trim() ?? ''))
	)
}

function has_side_effect_syntax(command: string): boolean {
	return SIDE_EFFECT_SYNTAX.test(command.replaceAll(ALLOWED_OPERATORS, ' '))
}

// The side-effect syntax is read on the typed part, since a double-quoted `$(cmd)` still runs; the pipe
// cut and the grouping are read on the blanked one, since a quoted `|` or `(` is text.
function is_rewritable_part(raw: string, judged: string): boolean {
	const pieces = judged.split('|')

	return (
		!has_side_effect_syntax(raw) &&
		!GROUP_SYNTAX.test(judged) &&
		is_filtered_check(pieces, typed_slices(raw, pieces, 1))
	)
}

// Where the part's code ends: an unquoted `#` opens a comment, which would swallow the closing `)`.
function code_end(judged: string): number {
	const comment = COMMENT_START.exec(judged)

	return comment === null ? judged.length : comment.index
}

// The part with its surrounding whitespace and any trailing comment kept outside the subshell, so the
// line reads as typed.
function wrapped(raw: string, judged: string): string {
	const code = raw.slice(0, code_end(judged))
	const core = code.trim()
	const lead = code.slice(0, code.indexOf(core))

	return `${lead}${PIPEFAIL_OPEN}${core}${PIPEFAIL_CLOSE}${raw.slice(lead.length + core.length)}`
}

// One part of the line as it will run: as typed where it masks nothing, wrapped where it masks a check a
// wrapper can carry, and `undefined` where it masks one no wrapper can.
function rewritten_part(raw: string, judged: string): string | undefined {
	if (!is_masked_verification(judged)) return raw

	return is_rewritable_part(raw, judged) ? wrapped(raw, judged) : undefined
}

// The command with every masked check wrapped, judged on the quote-blanked line and cut from the typed
// one at the same offsets — a `|` inside `grep -E "a|b"` is text, and the typed line keeps its quotes.
function pipefail_command(command: string): string | undefined {
	const judged = time_shell.blanked(command)

	if (judged === undefined || !is_masked_verification(command)) return undefined

	const pieces = shell_segments.parts_of(judged)
	const parts = typed_slices(command, pieces, 0).map((raw, index) =>
		rewritten_part(raw, pieces[index] ?? ''),
	)

	const rewritten = parts.includes(undefined) ? undefined : parts.join('')

	// A line masked as a whole but in no part wraps nothing, so no note may claim a wrap.
	return rewritten === command ? undefined : rewritten
}

// The call's input with each masked check wrapped, or `undefined` where the call is not a rewritable
// masking.
function pipefail_input(call: GuardedCall): Record<string, unknown> | undefined {
	if (call.name !== cost_blocks.BASH_TOOL || !json_value.is_record(call.input)) return undefined

	const command = pipefail_command(time_shell.bash_command(call.input))

	return command === undefined ? undefined : { ...call.input, command }
}

const piped_verification = {
	EARLY_EXIT_GREP,
	PIPED_VERIFICATION_REASON,
	PIPEFAIL_NOTE,
	VERIFICATION_COMMANDS,
	check_filters,
	is_masked_verification,
	keeps_verdict_intact,
	pipefail_input,
	runs_verification,
}

export { piped_verification }
