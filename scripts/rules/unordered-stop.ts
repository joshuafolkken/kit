import { existsSync, readFileSync } from 'node:fs'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import type { GuardRun } from '#scripts/josh/hook-decision'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { json_value } from '#scripts/lib/json-value'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { time_transcript_line } from '#scripts/time-runtime/time-transcript-line'
import type { DeliveredRule } from './delivered-rules'
import { last_prompt } from './last-prompt'
import { unasked_filing } from './unasked-filing'

// The consultation main line stops running work only on the person's order (2026-12-05). Asked
// whether the number of parallel producers could be limited — a question — the main line stopped
// four running producers with `TaskStop`. A question about how the session runs is answered, never
// acted on (`principles.md` → "consult-vs-execute").
//
// **The trigger is the harness's `TaskStop`** (the stop tool `claude-agent-argv.ts` launches), and
// **what the row guards is work the person's requests set running**: it binds only where the call's
// `task_id` is a subagent the transcript shows launched or resumed (`time_background.agent_launch_id`),
// so the session stopping a background shell it started for its own check (a served board read with
// `ws:local`) passes. The call carries the id alone; the transcript is what tells the two apart, and an
// id it does not show as a subagent passes, so the session's own cleanup is never refused. **A shell
// `kill` / `pkill` / `killall` is not guarded**: reading shell text for kills gave false refusals that
// stall runs; `principles.md` still binds the agent. Left unguarded too: a subagent whose launch line
// is gone from the transcript, and a session whose last prompt lies further back than the prompt reach
// (`last_prompt.prompt_reach`): with no prompt found the row cannot tell a consultation turn, so it
// lets the stop through, as for an unknown task id. **The order is the person's last prompt**
// (`last_prompt.person_prompt`, read as `unasked-filing` reads it): a clause of their own words —
// quotes and code removed — that is a stop, reduce or change verb in its plain request form, not a
// question. Japanese: the te-form of one of the stop or reduce verbs in `ORDERS`, or "make it N
// people", at the clause end, bare or with a request ending. English: a clause that opens with stop /
// kill / cancel / halt / abort / reduce. A clause ending in a question mark orders nothing. **When
// a prompt is found and unsure it refuses**: a false refusal costs one question to the person, a false
// allow is the failure this row exists for. A prompt not found is the exception above: it passes.
// The rows each phrase takes: `unordered-stop.test.ts`.
//
// Quiet off the consultation main line: a subagent stopping its own children, a launched session, a
// lane child, an unattended run. **A run the person ordered is no consultation turn**: under a last
// prompt that is a run command (`fullrun #N`, `backlogrun`, …) the run stops what it started — its
// reviewer, its producer. A resumed `backlogrun` is read from its carry record, whatever the
// prompt; a resumed `fullrun` / `halfrun` / `prrun` / `kickoff` whose last prompt is not the keyword
// has no such record and is held to the rule. A compaction summary is no prompt (`last-prompt.ts`), so
// a run that compacted still reads its keyword. The harness's own lifecycle makes no tool call, so it
// never reaches the row.

const STOP_TOOL = 'TaskStop'
const TASK_ID_KEY = 'task_id'
// Splits after each run of closing marks, so a clause holds marks only at its end.
const CLAUSE_SPLIT = /(?<=[。．.!！?？、,，\n])(?![。．.!！?？、,，\n])/u
const MARKS = /[。．.!！?？、,，\n]/gu
const QUESTION_MARK = /[?？]/u
const REQUEST_END = '(?:ください|下さい|くれ|ほしい|欲しい)?$'
const COUNT = String.raw`[0-9０-９一二三四五六七八九十]+\s*(?:人|体|つ|並列)`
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

function is_stop_call(call: GuardedCall): boolean {
	return call.name === STOP_TOOL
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
// transcript does not show — the session's own cleanup, which the row never refuses. An empty id would
// match every line whose blocks name no subagent, so it passes first.
function is_own_task_stop(tail: string, call: GuardedCall, run: GuardRun): boolean {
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
	if (prompt === undefined) return true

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
		brief:
			'`TaskStop` of a subagent with no stop order → answer with options, cost and a recommendation; wait for 「止めて」',
		topic: TOPIC,
		fires:
			'`TaskStop` of a subagent the transcript shows launched, on the consultation main line when the person’s last prompt orders no stop and is no run command — a resumed `fullrun` / `halfrun` / `prrun` / `kickoff` under a prompt that is not its keyword included. A shell `kill` / `pkill` / `killall` is not guarded: reading shell text for kills gave false refusals that stall runs, and `principles.md` still binds it. Every occurrence',
		quiet:
			'a prompt whose own words order it (「止めて」「停止して」「中断して」「減らして」「3 人にして」, “stop …”, not a question) or that is a run command (`fullrun #N`, `backlogrun`, …), a `TaskStop` of a background shell or of an id the transcript shows no subagent launch for, no prompt of the person’s within the prompt reach, a subagent, a launched session, a lane child or an unattended run (headless, the `backlogrun` parent)',
	},
}

const unordered_stop = { ROW, is_ordered, is_stop_call }

export { unordered_stop }
