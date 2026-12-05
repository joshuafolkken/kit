import { agent_session_role } from '#scripts/agent/agent-session-role'
import type { GuardRun } from '#scripts/josh/hook-decision'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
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
// **The trigger is the call that stops a running task**: the harness's `TaskStop` (a background
// agent or shell; the stop tool `claude-agent-argv.ts` launches) or a shell `kill` / `pkill` /
// `killall`. **The order is the person's last prompt**
// (`last_prompt.person_prompt`, read as `unasked-filing` reads it): a clause of their own words —
// quotes and code removed — that is a stop, reduce or change verb in its plain request form, not a
// question. Japanese: the te-form of one of the stop or reduce verbs in `ORDERS`, or "make it N
// people", at the clause end, bare or with a request ending. English: a clause that opens with stop /
// kill / cancel / halt / abort / reduce. A clause ending in a question mark orders nothing. **When
// unsure it refuses**: a false refusal costs one question to the person, a false allow is the
// failure this row exists for. The rows each phrase takes: `unordered-stop.test.ts`.
//
// Quiet off the consultation main line: a subagent stopping its own children, a launched session, a
// lane child. The harness's own lifecycle makes no tool call, so it never reaches the row.

const STOP_TOOL = 'TaskStop'
const KILL_PROGRAMS: ReadonlySet<string> = new Set(['kill', 'pkill', 'killall'])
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

function is_kill_command(command: string): boolean {
	return shell_segments
		.segments_of(command)
		.some((segment) => KILL_PROGRAMS.has(git_argv.program_of(segment)?.name ?? ''))
}

const is_kill_call = bash_triggers.on_bash_command(is_kill_command)

function is_stop_call(call: GuardedCall): boolean {
	return call.name === STOP_TOOL || is_kill_call(call)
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

function is_off_main_line(run: GuardRun): boolean {
	if (run.is_unit === true || agent_session_role.is_launched(run.context.env)) return true

	return lane_child_marker.is_child_of(run.context.cwd, run.context.env)
}

function is_stand_down(tail: string, _call: GuardedCall, run: GuardRun): boolean {
	if (is_off_main_line(run)) return true
	const prompt = last_prompt.person_prompt(last_prompt.prompt_reach(tail, run.transcript))

	return prompt !== undefined && is_ordered(prompt)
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
			'`TaskStop` or a shell `kill` / `pkill` / `killall` on the consultation main line when the person’s last prompt orders no stop. Every occurrence',
		quiet:
			'a prompt whose own words order it (「止めて」「停止して」「中断して」「減らして」「3 人にして」, “stop …”, not a question), a subagent, a launched session or a lane child',
	},
}

const unordered_stop = { ROW, is_ordered, is_stop_call }

export { unordered_stop }
