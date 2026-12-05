import { existsSync, readFileSync } from 'node:fs'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import type { GuardRun } from '#scripts/josh/hook-decision'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { json_value } from '#scripts/lib/json-value'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { time_transcript_line } from '#scripts/time-runtime/time-transcript-line'
import { bash_triggers } from './bash-triggers'
import type { DeliveredRule } from './delivered-rules'
import { git_argv } from './git-argv'
import { last_prompt } from './last-prompt'
import { shell_segments } from './shell-segments'
import { unasked_filing } from './unasked-filing'

// The consultation main line stops running work only on the person's order (2026-12-05). Asked
// whether the number of parallel producers could be limited — a question — the main line stopped
// four running producers with `TaskStop`. A question about how the session runs is answered, never
// acted on (`principles.md` → "consult-vs-execute").
//
// **The trigger is the call that stops a running task**: the harness's `TaskStop` (the stop tool
// `claude-agent-argv.ts` launches) or a shell `kill` / `pkill` / `killall`, one `xargs` runs too — a
// `kill` whose signal is `0` (a liveness probe), `l` (the signal list) or `CONT` (a resume) stops
// nothing. **What the row guards is work the person's
// requests set running**: a `TaskStop` binds only where its `task_id` is a subagent the transcript shows
// launched or resumed (`time_background.agent_launch_id`), so the session stopping a background shell
// it started for its own check (a served board read with `ws:local`) passes. The call carries the id
// alone; the transcript is what tells the two apart, and an id it does not show as a subagent passes,
// so the session's own cleanup is never refused. Left unguarded: a subagent whose launch line is gone
// from the transcript, a background shell that itself runs a lane, and a kill a nested shell or script
// runs (`sh -c "kill …"`, `eval`), whose command is not read. **The order is the person's last prompt**
// (`last_prompt.person_prompt`, read as `unasked-filing` reads it): a clause of their own words —
// quotes and code removed — that is a stop, reduce or change verb in its plain request form, not a
// question. Japanese: the te-form of one of the stop or reduce verbs in `ORDERS`, or "make it N
// people", at the clause end, bare or with a request ending. English: a clause that opens with stop /
// kill / cancel / halt / abort / reduce. A clause ending in a question mark orders nothing. **When
// unsure it refuses**: a false refusal costs one question to the person, a false allow is the
// failure this row exists for. The rows each phrase takes: `unordered-stop.test.ts`.
//
// Quiet off the consultation main line: a subagent stopping its own children, a launched session, a
// lane child, an unattended run. **A run the person ordered is no consultation turn**: under a last
// prompt that is a run command (`fullrun #N`, `backlogrun`, …) the run stops what it started — its
// preview server, its reviewer. A resumed `backlogrun` is read from its carry record, whatever the
// prompt; a resumed `fullrun` / `halfrun` / `prrun` / `kickoff` whose last prompt is not the keyword
// has no such record and is held to the rule. A compaction summary is no prompt (`last-prompt.ts`), so
// a run that compacted still reads its keyword. The harness's own lifecycle makes no tool call, so it
// never reaches the row.

const STOP_TOOL = 'TaskStop'
const TASK_ID_KEY = 'task_id'
const KILL = 'kill'
const XARGS = 'xargs'
const KILL_PROGRAMS: ReadonlySet<string> = new Set([KILL, 'pkill', 'killall'])
// The `kill` options that name the signal in the next word.
const SIGNAL_OPTIONS: ReadonlySet<string> = new Set(['-s', '-n'])
// The `kill` signals that stop nothing, upper-cased: `0` probes a process, `l` / `L` lists the signals,
// `CONT` resumes one. By name only: a signal's number differs by platform (18 resumes on Linux
// but stops a process on macOS).
const NON_STOP_SIGNALS: ReadonlySet<string> = new Set(['0', 'L', 'CONT', 'SIGCONT'])
// The `xargs` options whose value is the next word when not attached (BSD and GNU).
const XARGS_VALUE_OPTIONS: ReadonlySet<string> = new Set([
	'-I',
	'-J',
	'-L',
	'-n',
	'-P',
	'-R',
	'-S',
	'-s',
	'-E',
	'-d',
	'-a',
])
const VALUE_OPTION_WORDS = 2
const END_OF_OPTIONS = '--'
// Splits after each run of closing marks, so a clause holds marks only at its end.
const CLAUSE_SPLIT = /(?<=[。．.!！?？、,，\n])(?![。．.!！?？、,，\n])/u
const MARKS = /[。．.!！?？、,，\n]/gu
const QUESTION_MARK = /[?？]/u
const REQUEST_END = '(?:ください|下さい|くれ|ほしい|欲しい)?$'
const COUNT = '[0-9０-９一二三四五六七八九十]+\\s*(?:人|体|つ|並列)'
const ORDERS: ReadonlyArray<RegExp> = [
	new RegExp(
		`(?:止め|とめ|停止し|中断し|中止し|減らし|キャンセルし|終了し|終わらせ|落とし)て${REQUEST_END}`,
		'u',
	),
	new RegExp(`${COUNT}(?:まで)?に(?:して|減らして|絞って)${REQUEST_END}`, 'u'),
	/^(?:please\s+)?(?:stop|kill|cancel|halt|abort|reduce)\b/iu,
]
const TOPIC = '`prompts/collaboration-workflow/principles.md` → "consult-vs-execute"'
const REASON =
	'⛔ unordered stop: running work changes only on the person’s order, and their last prompt does ' +
	'not order a stop. Answer the question with what can be done, its cost and your recommendation, ' +
	`then wait for their order (「止めて」, “stop it”). Fires on every occurrence (${TOPIC}).`

// The signal a `kill`'s arguments name, upper-cased: `-s CONT`, `-CONT`, `-0`; '' for none.
function signal_of(args: ReadonlyArray<string>): string {
	const [first = '', second = ''] = args
	if (SIGNAL_OPTIONS.has(first)) return second.toUpperCase()

	return first.startsWith('-') ? first.slice(1).toUpperCase() : ''
}

// A call that sends a stopping signal: `kill` / `pkill` / `killall`, but not a `kill` whose signal
// stops nothing.
function is_stopping_kill(name: string, args: ReadonlyArray<string>): boolean {
	if (!KILL_PROGRAMS.has(name)) return false

	return name !== KILL || !NON_STOP_SIGNALS.has(signal_of(args))
}

// Where `xargs`' program stands in its arguments: the first word past its options and `--`; an option
// in `XARGS_VALUE_OPTIONS` takes the next word (`-n 1`), an attached value (`-n1`, `-I{}`) none.
function is_option(word: string | undefined): word is string {
	return word !== undefined && word.startsWith('-') && word !== END_OF_OPTIONS
}

function option_words(option: string): number {
	return XARGS_VALUE_OPTIONS.has(option) ? VALUE_OPTION_WORDS : 1
}

function xargs_program_at(args: ReadonlyArray<string>): number {
	let at = 0

	for (let word = args[at]; is_option(word); word = args[at]) at += option_words(word)

	return args[at] === END_OF_OPTIONS ? at + 1 : at
}

// The same, where `xargs` runs the program: read from it on (`pgrep … | xargs -n1 kill`).
function is_kill_program(name: string, args: ReadonlyArray<string>): boolean {
	if (name !== XARGS) return is_stopping_kill(name, args)
	const at = xargs_program_at(args)

	return is_stopping_kill(args[at] ?? '', args.slice(at + 1))
}

function is_kill_segment(segment: string): boolean {
	const call = git_argv.program_of(segment)

	return call !== undefined && is_kill_program(call.name, call.args)
}

function is_kill_command(command: string): boolean {
	return shell_segments.commands_of(command).some((segment) => is_kill_segment(segment))
}

const is_kill_call = bash_triggers.on_bash_command(is_kill_command)

function is_stop_call(call: GuardedCall): boolean {
	return call.name === STOP_TOOL || is_kill_call(call)
}

function task_id_of(call: GuardedCall): string {
	const id = json_value.is_record(call.input) ? call.input[TASK_ID_KEY] : undefined

	return typeof id === 'string' ? id : ''
}

function is_agent_launch_line(line: string, id: string): boolean {
	const blocks = time_transcript_line.parse_line(line)?.blocks ?? []

	return blocks.some((block) => block.agent_id === id)
}

// The transcript shows `id` launched or resumed as a subagent: a line naming it whose tool result is
// that launch. Read from the transcript where it is there, else from the tail.
function is_subagent_task(id: string, tail: string, transcript_path: string): boolean {
	const text = existsSync(transcript_path) ? readFileSync(transcript_path, 'utf8') : tail

	return text
		.split('\n')
		.filter((line) => line.includes(id))
		.some((line) => is_agent_launch_line(line, id))
}

// A `TaskStop` of anything but a subagent: a background shell this session started, or an id the
// transcript does not show — the session's own cleanup, which the row never refuses.
function is_own_task_stop(tail: string, call: GuardedCall, run: GuardRun): boolean {
	if (call.name !== STOP_TOOL) return false
	const id = task_id_of(call)

	return id === '' || !is_subagent_task(id, tail, run.transcript)
}

// A clause orders when, without its closing marks, it reads as a request; a question mark orders nothing.
function is_order_clause(clause: string): boolean {
	if (QUESTION_MARK.test(clause)) return false
	const body = clause.replaceAll(MARKS, '').trim()

	return ORDERS.some((pattern) => pattern.test(body))
}

// The person's own words order a stop, a reduction or a change of the running work.
function is_ordered(prompt: string): boolean {
	return unasked_filing
		.own_words(prompt)
		.split(CLAUSE_SPLIT)
		.some((clause) => is_order_clause(clause))
}

// Not the consultation main line: a subagent, a launched session, a lane child, or an unattended run
// (`unasked_filing.is_unattended`: headless, or the `backlogrun` parent the carry record names).
function is_off_main_line(run: GuardRun): boolean {
	const { context } = run
	if (run.is_unit === true || agent_session_role.is_launched(context.env)) return true

	return (
		lane_child_marker.is_child_of(context.cwd, context.env) || unasked_filing.is_unattended(context)
	)
}

function is_stand_down(tail: string, call: GuardedCall, run: GuardRun): boolean {
	if (is_own_task_stop(tail, call, run) || is_off_main_line(run)) return true
	const prompt = last_prompt.person_prompt(last_prompt.prompt_reach(tail, run.transcript))
	if (prompt === undefined) return false

	return is_ordered(prompt) || unasked_filing.is_run_command(prompt)
}

const ROW: DeliveredRule = {
	id: 'unordered-stop',
	is_trigger: is_stop_call,
	reason: REASON,
	already_satisfied: is_stand_down,
	decide: (): boolean => true,
	about: {
		title: 'Running work stops only on the person’s order',
		topic: TOPIC,
		fires:
			'`TaskStop` of a subagent the transcript shows launched, or a shell `kill` / `pkill` / `killall`, one `xargs` runs too (not a `kill` of signal `0` / `l` / `CONT`; not one a nested `sh -c` or `eval` runs), on the consultation main line when the person’s last prompt orders no stop — a resumed `fullrun` / `halfrun` / `prrun` / `kickoff` under a prompt that is not its keyword included. Every occurrence',
		quiet:
			'a prompt whose own words order it (「止めて」「停止して」「中断して」「減らして」「3 人にして」, “stop …”, not a question) or that is a run command (`fullrun #N`, `backlogrun`, …), a `TaskStop` of a background shell or of an id the transcript shows no subagent launch for, a subagent, a launched session, a lane child or an unattended run (headless, the `backlogrun` parent)',
	},
}

const unordered_stop = { ROW, is_ordered, is_stop_call }

export { unordered_stop }
