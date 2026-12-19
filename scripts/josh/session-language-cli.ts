import { agent_session_role } from '#scripts/agent/agent-session-role'
import { backlogrun_launch } from '#scripts/backlog/backlogrun-launch'
import { github_link } from '#scripts/discovery/github-link'
import { no_filing_declaration } from '#scripts/hooks/no-filing-declaration'
import { person_instruction } from '#scripts/hooks/person-instruction'
import { confirmation_ledger } from '#scripts/notify/confirmation-ledger'
import { design_stop } from '#scripts/rules/design-consultation'
import { run_carry } from '#scripts/run/carry/run-carry'
import { session_handoff_line } from './session-handoff-line'
import { session_language, type Resolution } from './session-language'

// `josh session:lang` — say, on stdout, which language this session writes in, so a
// `SessionStart` / `UserPromptSubmit` hook injects the resolved value into context every turn.
// Before this, `JOSH_SESSION_LANG` lived only in `.env` — a personal,
// non-committed file the harness never loads into the process environment — so the value was
// invisible unless the agent read the file itself, and a one-word prompt like `diag` had nothing to
// infer a language from and drifted to the surrounding English.
//
// **The `.env` read reuses the one loader** (`josh_environment_file.load_environment_file`) rather
// than a second parser, and keeps node's precedence: a value already in the process environment wins
// over the file's. Unset, empty and no-`.env` all resolve to `ja`, because a worktree without a
// `.env`, a cloud session and a consumer repository are exactly where the drift recurs.
//
// The line itself is a script-fixed string, so it stays English by the same rule that pins the
// Telegram header labels and the `--notify-message` default (`CLAUDE.md` → "Output language").

//
// **The same hook carries the board rule while a `backlogrun` is live.** The rule
// that a progress question is answered with `run:board --chat` is read only by the session driving a
// run, so a session asked from the side never met it. The prompt is the one moment every session
// shares, and the line is gated on the run being live, so a repository with no run pays nothing for
// it. Live is `backlogrun_launch.is_running`'s answer, not a second reading of the records.
//
// **And the `run:handoff` line on a consultation model** — `session-handoff-line.ts`, read off the
// hook's stdin payload.

const { DEFAULT_SESSION_LANG, ENV_KEY, resolve_session_lang } = session_language

const INVESTIGATION_RULE =
	'For cause or improvement questions, investigate state, logs and code; cite evidence and uncertainty, even with quoted board lines. For mixed questions, do both.'
const BOARD_LINE = `Live backlogrun: for progress-only questions, run \`pnpm josh run:board --chat\`; relay output verbatim in one code block. ${INVESTIGATION_RULE}`
// A session that declared no-filing work is asked about its own requests, not the run's.
const DECLARED_PROGRESS_LINE = `${no_filing_declaration.PROGRESS_RULE} ${INVESTIGATION_RULE}`

interface LivePorts {
	// The common git directory the run's records are keyed on; `undefined` outside a repository.
	repository_directory: () => Promise<string | undefined>
	is_running: (git_directory: string) => boolean
}

const LIVE_PORTS: LivePorts = {
	repository_directory: run_carry.repository_directory,
	is_running: backlogrun_launch.is_running,
}

// The file load happens in `session-language-main.ts`, on the command path only; the resolver reads
// the environment.
// The line carries the value alone: what the language covers is `CLAUDE.md` → "Output language",
// already in context every turn, so repeating it here only spent context on each prompt.
function language_line(resolution: Resolution): string {
	return `Session language (${ENV_KEY}): ${resolution.lang}`
}

// The default prints nothing — that resident line already names `ja`.
function format_line(resolution: Resolution): string {
	if (resolution.is_default) return ''

	return language_line(resolution)
}

// The `compact` start's line (`session-lang --compact`): a compaction summary can come out in another
// language and the turns after it follow the summary, so the line is printed even for the `ja`
// default. It answers no confirmation — `print_prompt_lines` does that because a person typed.
function print_compact_line(): void {
	console.info(language_line(resolve_session_lang()))
}

// A throw is answered `false`: a hook that failed here would cost the prompt its language line too.
async function is_run_live(ports: LivePorts = LIVE_PORTS): Promise<boolean> {
	try {
		const git_directory = await ports.repository_directory()

		return git_directory !== undefined && ports.is_running(git_directory)
	} catch {
		return false
	}
}

function progress_line(is_live: boolean, declared: string): string {
	if (!is_live) return ''

	return declared === '' ? BOARD_LINE : DECLARED_PROGRESS_LINE
}

// `handoff` is `session_handoff_line`'s answer for this prompt's payload, `declared` the session's
// no-filing declaration line (`no-filing-declaration.ts`); each `''` when it has none.
// `is_no_filing` — declared, or the prompt's own no-filing phrase — puts the no-filing procedure in
// the scope line (joshuafolkken/kit#9520). `design` is `design_stop.prompt_hint`'s line
// (joshuafolkken/kit#9533).
function is_line(line: string | undefined): line is string {
	return line !== undefined && line !== ''
}

interface PromptNotes {
	handoff?: string
	declared?: string
	is_no_filing?: boolean
	design?: string
	grant?: string
}

function prompt_lines(
	resolution: Resolution,
	is_live: boolean,
	{ handoff, declared = '', is_no_filing = declared !== '', design, grant }: PromptNotes = {},
): Array<string> {
	return [
		agent_session_role.scope_line(process.env, github_link.is_linked, is_no_filing),
		format_line(resolution),
		progress_line(is_live, declared),
		handoff,
		declared,
		design,
		grant,
	].filter(is_line)
}

// A person's prompt is the answer to every confirmation this checkout left open
// (`confirmation-ledger.ts`).
async function print_prompt_lines(
	read_payload: () => Promise<string> = session_handoff_line.read_stdin,
	answer_open: () => Promise<void> = confirmation_ledger.answer,
): Promise<void> {
	await answer_open()
	const payload = await read_payload()
	const handoff = session_handoff_line.handoff_line(payload)
	const declared = no_filing_declaration.prompt_line(payload)
	const is_no_filing = declared !== '' || no_filing_declaration.is_requested(payload)
	const design = design_stop.prompt_hint(payload)
	const grant = person_instruction.prompt_hint(payload, process.env)
	const notes = { handoff, declared, is_no_filing, design, grant }
	const lines = prompt_lines(resolve_session_lang(), await is_run_live(), notes)

	for (const line of lines) console.info(line)
}

const session_language_cli = {
	BOARD_LINE,
	DECLARED_PROGRESS_LINE,
	DEFAULT_SESSION_LANG,
	ENV_KEY,
	format_line,
	is_run_live,
	print_compact_line,
	print_prompt_lines,
	prompt_lines,
	resolve_session_lang,
}

export type { LivePorts, PromptNotes }
export { session_language_cli }
