import { describe, expect, it } from 'vitest'
import { concise_reply } from './concise-reply'
import { reply_close } from './reply-close'
import { rule_value_fixture } from './rule-value-fixture'
import { stop_decision } from './stop-decision'
import { stop_rules, type StopContext } from './stop-rules'
import { stop_rules_fixture } from './stop-rules-fixture'

const { prose_context: context } = stop_rules_fixture
const { reading_for, session, stop_line } = rule_value_fixture

const OPEN_REPLY = 'The gate passed and the pull request is open.'
const AGENT_LINE = 'Agent instructions: none'
const NOTHING_LEFT_REPLY = `${OPEN_REPLY}\n\nNext: none\n${AGENT_LINE}`
const NEXT_REPLY = `${OPEN_REPLY}\n\nNext: wait for the review\n${AGENT_LINE}`
const NONE_CLOSE_JA = 'エージェント指示: なし\n次の一手: なし'
const LONG_REPLY = 'The gate passed and the pull request is open. '.repeat(20)
// A turn a notice opened while a subagent delegated since the person's last prompt is still out.
const WAITING = { notice_turn: true, agent_pending: true, delegated_out: true }
// The close the stop asks for while a delegated subagent is out: the agent line only when changed.
const DELEGATED_CLOSE = { is_pending: true, requires_agent: false, is_notice_turn: true }
const NEXT_ONLY = 'Next: wait for two reports'
// Each thing that makes a nothing-left close false.
const PENDING_WORK: ReadonlyArray<readonly [string, Partial<StopContext>]> = [
	['a background task', { background_pending: true }],
	['a subagent', { agent_pending: true }],
	['a command', { command_pending: true }],
	['an undelivered completion notice', { notice_queued: true }],
]

// joshuafolkken/kit#8299: a reply with no close line is sent back once.
describe('stop_rules.stop_outcome — reply close', () => {
	it('sends back a reply with no close line', () => {
		const { reason } = stop_rules.stop_outcome(context({ message: OPEN_REPLY }))

		expect(reason).toContain(reply_close.REASON_OPENING)
	})

	it('sends a reply back only once — the loop-breaker lets the rewrite stop', () => {
		const looped = context({ message: OPEN_REPLY, stop_hook_active: true })

		expect(stop_rules.stop_outcome(looped).reason).toBeUndefined()
	})

	it('stands down in a headless session, whose reply has no reader', () => {
		const headless = context({ message: OPEN_REPLY, headless_agent: true })

		expect(stop_rules.stop_outcome(headless).reason).toBeUndefined()
	})

	it.each([
		['a lane child', { lane_child: true }],
		['the backlogrun parent', { backlog_parent: true }],
	])('stands down in %s, an unattended session', (_name, unattended) => {
		const outcome = stop_rules.stop_outcome(context({ message: OPEN_REPLY, ...unattended }))

		expect(outcome.reason ?? '').not.toContain(reply_close.REASON_OPENING)
	})

	it('leaves a held stop with no decision to the decision refusal', () => {
		const { reason } = stop_rules.stop_outcome(context({ hold_issue: '7', message: OPEN_REPLY }))

		expect(reason).toBe(stop_decision.DECISION_REASON)
	})

	it('asks for the close in a language refusal too', () => {
		const drifted = context({ message: OPEN_REPLY, session_lang: 'ja' })
		const expected = `${stop_rules.build_language_reason('ja')}${reply_close.close_note('ja')}`

		expect(stop_rules.stop_outcome(drifted).reason).toBe(expected)
	})

	it('asks for no resend and for the close alone in one length refusal', () => {
		const { reason } = stop_rules.stop_outcome(context({ message: LONG_REPLY }))

		expect(reason?.startsWith(concise_reply.REASON_OPENING)).toBe(true)
		expect(reason).toContain(reply_close.close_note('en'))
	})
})

// joshuafolkken/kit#9662: a numbered row waiting on the user, left off the close, is sent back.
describe('stop_rules.stop_outcome — numbered rows left off the close', () => {
	const ROWS = `${OPEN_REPLY}\n\n1. File it (recommended)\n2. Skip it (recommended)`

	it('sends back a close that leaves out a recommended row', () => {
		const partial = context({ message: `${ROWS}\n\nNext: file 1\n${AGENT_LINE}` })

		expect(stop_rules.stop_outcome(partial).reason).toContain(reply_close.OMITTED_OPENING)
	})

	it('passes a close citing every recommended row', () => {
		const full = context({ message: `${ROWS}\n\nNext: file 1, skip 2\n${AGENT_LINE}` })

		expect(stop_rules.stop_outcome(full).reason).toBeUndefined()
	})
})

// joshuafolkken/kit#9803: a close listing a decision on a turn the person opened needs a decision table.
describe('stop_rules.stop_outcome — a close listing a decision with no decision table', () => {
	const DECISION_REPLY = `${OPEN_REPLY}\n\n${AGENT_LINE}\nNext: pick the next step\n- 2. Check the log (recommended: run)`

	it('sends back the reply on a turn the person opened', () => {
		const { reason } = stop_rules.stop_outcome(context({ message: DECISION_REPLY }))

		expect(reason).toBe(reply_close.build_table_reason())
	})

	it('passes the reply on a turn a notice opened', () => {
		const notice = context({ message: DECISION_REPLY, notice_turn: true })

		expect(stop_rules.stop_outcome(notice).reason).toBeUndefined()
	})

	it('keeps the wait refusal on a notice turn while a delegated report is out', () => {
		const { reason } = stop_rules.stop_outcome(context({ message: DECISION_REPLY, ...WAITING }))

		expect(reason).toContain(reply_close.WAITING_OPENING)
		expect(reason).not.toContain(reply_close.TABLE_OPENING)
	})

	it('passes the reply in an unattended session', () => {
		const lane = context({ message: DECISION_REPLY, lane_child: true })

		expect(stop_rules.stop_outcome(lane).reason).toBeUndefined()
	})
})

// A turn an automated notice opened, with nothing new, is answered with the two close lines alone.
// A reply without them, on that turn or the person's, is sent back for the close.
describe('stop_rules.stop_outcome — a no-news reply to an automated notice', () => {
	const PLAIN = 'Nothing new since the last report.'
	const QUIET = `${AGENT_LINE}\nNext: wait for the reports`

	it('lets the two close lines stop on a notice turn', () => {
		const quiet = context({ message: QUIET, notice_turn: true })

		expect(stop_rules.stop_outcome(quiet).reason).toBeUndefined()
	})

	it('lets them stop while work is still pending', () => {
		const pending = context({ message: QUIET, notice_turn: true, agent_pending: true })

		expect(stop_rules.stop_outcome(pending).reason).toBeUndefined()
	})

	it('sends a plain line back on a turn the person opened', () => {
		const { reason } = stop_rules.stop_outcome(context({ message: PLAIN, notice_turn: false }))

		expect(reason).toContain(reply_close.REASON_OPENING)
	})

	it.each([
		['one plain line', PLAIN],
		['the next-step line alone', 'Next: wait for the reports'],
		['a recap on several lines', `${OPEN_REPLY}\n\n${OPEN_REPLY}`],
		['a line over the limit', 'x'.repeat(reply_close.QUIET_NOTICE_LIMIT + 1)],
	])('sends back %s on a notice turn', (_name, message) => {
		const { reason } = stop_rules.stop_outcome(context({ message, notice_turn: true }))

		expect(reason).toContain(reply_close.REASON_OPENING)
	})

	it('still refuses a long reply on a notice turn for its length and its close', () => {
		const { reason } = stop_rules.stop_outcome(context({ message: LONG_REPLY, notice_turn: true }))

		expect(reason).toContain(concise_reply.REASON_OPENING)
		expect(reason).toContain(reply_close.close_note('en'))
	})
})

// The notice exempts the numbered-row check, never a nothing-left claim over pending work.
describe('stop_rules.stop_outcome — a nothing-left no-news reply to an automated notice', () => {
	const CLAIM = { message: `${AGENT_LINE}\nNext: Nothing left in this session.`, notice_turn: true }

	it.each(PENDING_WORK)('sends it back while %s is pending', (_name, pending) => {
		const { reason } = stop_rules.stop_outcome(context({ ...CLAIM, ...pending }))

		expect(reason).toBe(reply_close.build_pending_reason('en'))
	})

	it.each([
		['later in the line', `${AGENT_LINE}\nNext: Checked. Nothing left in this session.`],
		['worded apart from the none value', `${AGENT_LINE}\n次の一手: やり残しはない。`],
		['as the none value', `${AGENT_LINE}\nNext: none`],
		['as the Japanese none value', NONE_CLOSE_JA],
	])('sends back the claim %s while work is pending', (_name, message) => {
		const { reason } = stop_rules.stop_outcome(
			context({ ...CLAIM, message, background_pending: true }),
		)

		expect(reason).toContain(reply_close.PENDING_OPENING)
	})

	it('sends back the none close while a delegated report is out', () => {
		const { reason } = stop_rules.stop_outcome(context({ ...WAITING, message: NONE_CLOSE_JA }))

		expect(reason).toContain(reply_close.PENDING_OPENING)
	})

	it('lets it stop when no work is pending', () => {
		expect(stop_rules.stop_outcome(context(CLAIM)).reason).toBeUndefined()
	})
})

// joshuafolkken/kit#9004: a nothing-left close is false while a background task still runs.
describe('stop_rules.stop_outcome — nothing-left close while work is pending', () => {
	it.each(PENDING_WORK)('sends back the close while %s is pending', (_name, pending) => {
		const { reason } = stop_rules.stop_outcome(context({ message: NOTHING_LEFT_REPLY, ...pending }))

		expect(reason).toBe(reply_close.build_pending_reason('en'))
	})

	it('passes the close when no work is pending', () => {
		expect(stop_rules.stop_outcome(context({ message: NOTHING_LEFT_REPLY })).reason).toBeUndefined()
	})

	it('passes a next-step close while work is pending', () => {
		const pending = context({ message: NEXT_REPLY, background_pending: true })

		expect(stop_rules.stop_outcome(pending).reason).toBeUndefined()
	})

	it('asks for the pending fix in a language refusal too', () => {
		const drifted = context({
			message: NOTHING_LEFT_REPLY,
			session_lang: 'ja',
			agent_pending: true,
		})
		const expected = `${stop_rules.build_language_reason('ja')}${reply_close.pending_note('ja')}`

		expect(stop_rules.stop_outcome(drifted).reason).toBe(expected)
	})

	it('credits the pending refusal to the reply-close row', () => {
		const stop = stop_line(reply_close.build_pending_reason('en'))
		const reading = reading_for('reply-close', [[`${session('ls')}\n${stop}`]])

		expect(reading.refusals).toBe(1)
	})

	// `rule-value.ts` credits a refusal by its reason's first 48 characters, so the opening the reason
	// had before the agent-instructions line joined the close still counts.
	it('credits a refusal with the former opening to the reply-close row', () => {
		const former = `⛔ reply close: your reply's last paragraph has no close line of a section.`
		const reading = reading_for(reply_close.ROW.id, [[`${session('ls')}\n${stop_line(former)}`]])

		expect(reading.refusals).toBe(1)
	})
})

// The wait reply carries the agent line too: a bare wait line is sent back.
describe('stop_rules.stop_outcome — a wait reply with no close', () => {
	it('sends back a one-line wait reply with no close', () => {
		const plain = context({ message: 'Waiting for two reports.', ...WAITING })

		expect(stop_rules.stop_outcome(plain).reason).toContain(reply_close.WAITING_OPENING)
	})
})

// joshuafolkken/kit#9638: a notice turn while a delegated subagent is out replies its close alone.
describe('stop_rules.stop_outcome — a reply while a delegated report is out', () => {
	it('sends back a multi-line reply', () => {
		const { reason } = stop_rules.stop_outcome(context({ message: NEXT_REPLY, ...WAITING }))

		expect(reason).toContain(reply_close.WAITING_OPENING)
	})

	it('sends back an over-long reply with the wait refusal and the close note, no length note', () => {
		const { reason } = stop_rules.stop_outcome(context({ message: LONG_REPLY, ...WAITING }))

		expect(reason).toContain(reply_close.WAITING_OPENING)
		expect(reason).not.toContain(concise_reply.REASON_OPENING)
		expect(reason).toContain(reply_close.close_note('en', DELEGATED_CLOSE))
		expect(reason).not.toContain(reply_close.REASON_OPENING)
		expect(reason?.split('do not repeat your previous reply')).toHaveLength(2)
		expect(reason).not.toMatch(/resend/u)
	})

	it.each([
		['the two close lines', `${AGENT_LINE}\n${NEXT_ONLY}`],
		['a lone next-step line', NEXT_ONLY],
	])('passes %s naming the wait', (_name, message) => {
		expect(stop_rules.stop_outcome(context({ message, ...WAITING })).reason).toBeUndefined()
	})

	it('passes the close lines listing the pending user decisions', () => {
		const message = `${AGENT_LINE}\nNext: decide F1 (recommended: A)\n- F2 adoption\n- F3 adoption`

		expect(stop_rules.stop_outcome(context({ message, ...WAITING })).reason).toBeUndefined()
	})

	it.each([
		['the person opened the turn', { notice_turn: false }],
		['every report from the last prompt is back', { delegated_out: false }],
		['the session is a lane child', { lane_child: true }],
	])('does not ask for one line when %s', (_name, override) => {
		const { reason } = stop_rules.stop_outcome(
			context({ message: NEXT_REPLY, ...WAITING, ...override }),
		)

		expect(String(reason)).not.toContain(reply_close.WAITING_OPENING)
	})
})

// While a subagent delegated since the person's last prompt is out, the agent line is written only
// when something changed; the reply once every report is back carries it always.
describe('stop_rules.stop_outcome — the agent line while a delegated subagent is out', () => {
	const NEXT_ONLY_REPLY = `${OPEN_REPLY}\n\n${NEXT_ONLY}`

	it('passes a next-only close on a turn the person opened while one is out', () => {
		const person = context({ message: NEXT_ONLY_REPLY, agent_pending: true, delegated_out: true })

		expect(stop_rules.stop_outcome(person).reason).toBeUndefined()
	})

	it('sends back a next-only close on a notice turn once every report is back', () => {
		const settled = context({ message: NEXT_ONLY, notice_turn: true, agent_pending: true })

		expect(stop_rules.stop_outcome(settled).reason).toContain(reply_close.REASON_OPENING)
	})

	it('sends back a next-only close on a turn the person opened with no subagent out', () => {
		const { reason } = stop_rules.stop_outcome(context({ message: NEXT_ONLY_REPLY }))

		expect(reason).toContain(reply_close.REASON_OPENING)
	})

	it('does not widen to a background command that may never end', () => {
		const command = context({ message: NEXT_ONLY_REPLY, command_pending: true })

		expect(stop_rules.stop_outcome(command).reason).toContain(reply_close.REASON_OPENING)
	})
})

// The pending decisions' table goes on the reply to the user's message; a wait-turn reply lists labels.
describe('stop_rules.stop_outcome — a decision table while a delegated report is out', () => {
	const TABLE = '| # | Topic | Recommended |\n| --- | --- | --- |\n| D1 | adoption | A |'
	const CLOSE = `${AGENT_LINE}\nNext: wait for two reports\n- D1: user decides`

	it('passes the close lines listing the pending decision labels', () => {
		expect(stop_rules.stop_outcome(context({ message: CLOSE, ...WAITING })).reason).toBeUndefined()
	})

	it('sends back a table of the pending user decisions above the close lines', () => {
		const { reason } = stop_rules.stop_outcome(
			context({ message: `${TABLE}\n\n${CLOSE}`, ...WAITING }),
		)

		expect(String(reason)).toContain(reply_close.WAITING_OPENING)
	})

	it('still sends back prose beside the decision table', () => {
		const message = `${TABLE}\n\nThe report so far says A.\n\n${AGENT_LINE}\nNext: wait for two reports`
		const { reason } = stop_rules.stop_outcome(context({ message, ...WAITING }))

		expect(String(reason)).toContain(reply_close.WAITING_OPENING)
	})
})

// The loop-breaker lets the one-line wait rewrite stop unchecked, so the wait refusal names what
// that line must still carry.
describe('stop_rules.stop_outcome — the wait refusal carries the close and language notes', () => {
	it('names a drifted language and the missing close in the wait refusal', () => {
		const drifted = context({ message: LONG_REPLY, session_lang: 'ja', ...WAITING })
		const waiting = reply_close.waiting_reason(LONG_REPLY, '', true, 'ja') ?? ''
		const language = stop_rules.build_language_reason('ja')
		const expected = `${waiting} ${language}${reply_close.close_note('ja', DELEGATED_CLOSE)}`

		expect(stop_rules.stop_outcome(drifted).reason).toBe(expected)
	})

	it('never asks for a resend while it appends notes', () => {
		const drifted = context({ message: LONG_REPLY, session_lang: 'ja', ...WAITING })

		expect(stop_rules.stop_outcome(drifted).reason).not.toMatch(/resend|unchanged/u)
	})

	it('offers an open reply only the next-step close while the report is out', () => {
		const { reason } = stop_rules.stop_outcome(context({ message: LONG_REPLY, ...WAITING }))

		expect(reason).toContain('`Next: <what to do next>`')
		expect(reason).not.toContain('`Next: none`')
	})

	it('adds no close note to a wait refusal whose reply already closes', () => {
		const { reason } = stop_rules.stop_outcome(context({ message: NEXT_REPLY, ...WAITING }))

		expect(reason).toBe(reply_close.waiting_reason(NEXT_REPLY, '', true, 'en'))
	})

	it('credits the wait refusal to the reply-close row', () => {
		const stop = stop_line(reply_close.waiting_reason(NEXT_REPLY, '', true, 'en') ?? '')
		const reading = reading_for(reply_close.ROW.id, [[`${session('ls')}\n${stop}`]])

		expect(reading.refusals).toBe(1)
	})
})
