import { MS_PER_SECOND } from '#scripts/lib/timeouts'
import { describe, expect, it } from 'vitest'
import { piped_verification } from './piped-verification'
import { rule_refusal_loss, type RefusalLoss } from './rule-refusal-loss'
import { rule_value } from './rule-value'
import { rule_value_fixture } from './rule-value-fixture'

// joshuafolkken/kit#9844: the time and round trips a refusal holds a run up, refusal to the next call
// that came back clean.

const PIPED = 'piped-verification'
const PIPED_GATE = 'pnpm josh gate | head -5'
const GATE = 'pnpm josh gate'
const RETRY_SECONDS = 30
const SECOND_RETRY_SECONDS = 40
const WIDTH = 20
const SECONDS_PER_MINUTE = 60
const START_MS = Date.parse(rule_value_fixture.TIMESTAMP)

function at(seconds: number): string {
	return new Date(START_MS + seconds * MS_PER_SECOND).toISOString()
}

function refused(seconds: number): Array<string> {
	return [
		rule_value_fixture.call_line(PIPED_GATE, at(seconds)),
		rule_value_fixture.result_line(piped_verification.PIPED_VERIFICATION_REASON, at(seconds)),
	]
}

function succeeded(seconds: number): Array<string> {
	const result = { type: 'tool_result', content: 'ok' }
	const line = { type: 'user', timestamp: at(seconds + 1), message: { content: [result] } }

	return [rule_value_fixture.call_line(GATE, at(seconds)), JSON.stringify(line)]
}

function loss_of(lines: ReadonlyArray<string>): RefusalLoss | undefined {
	const entries = rule_value.timeline_of([lines.join('\n')])

	return rule_refusal_loss.read_entries(entries).get(PIPED)
}

function loss(refusals: number, lost_ms: number, waited_ms = 0): RefusalLoss {
	return { refusals, recovered: refusals, lost_ms, waited_ms, lost_trips: refusals }
}

// A person's prompt: a user line whose content is text, not a tool result.
function prompted(seconds: number, extra: Record<string, unknown> = {}): string {
	return JSON.stringify({
		type: 'user',
		timestamp: at(seconds),
		message: { content: 'go on' },
		...extra,
	})
}

describe('rule_refusal_loss.read_entries', () => {
	it('counts the time and round trips from a refusal to the next successful call', () => {
		expect(loss_of([...refused(0), ...succeeded(RETRY_SECONDS)])).toStrictEqual(
			loss(1, RETRY_SECONDS * MS_PER_SECOND),
		)
	})

	it('counts a refusal no call recovered from as refused, with no loss', () => {
		expect(loss_of(refused(0))).toStrictEqual({
			refusals: 1,
			recovered: 0,
			lost_ms: 0,
			waited_ms: 0,
			lost_trips: 0,
		})
	})

	it('keeps the loss open across a repeated refusal before the recovery', () => {
		const lines = [...refused(0), ...refused(RETRY_SECONDS), ...succeeded(SECOND_RETRY_SECONDS)]

		expect(loss_of(lines)).toStrictEqual(loss(2, SECOND_RETRY_SECONDS * MS_PER_SECOND))
	})
})

// The split this reading exists for: a loss that spans input from outside the run is a wait.
describe('rule_refusal_loss.read_entries — retry and wait', () => {
	const LOST_MS = SECOND_RETRY_SECONDS * MS_PER_SECOND

	it('counts a loss that spans a prompt as waited', () => {
		const lines = [...refused(0), prompted(RETRY_SECONDS), ...succeeded(SECOND_RETRY_SECONDS)]

		expect(loss_of(lines)).toStrictEqual(loss(1, LOST_MS, LOST_MS))
	})

	it('counts a loss that spans a background task notice as waited', () => {
		const notice = '<task-notification>\n<task-id>b1</task-id>\n</task-notification>'
		const line = JSON.stringify({
			type: 'queue-operation',
			timestamp: at(RETRY_SECONDS),
			content: notice,
		})
		const lines = [...refused(0), line, ...succeeded(SECOND_RETRY_SECONDS)]

		expect(loss_of(lines)).toStrictEqual(loss(1, LOST_MS, LOST_MS))
	})

	it.each([
		['a harness reminder', { isMeta: true }],
		["a subagent's line", { isSidechain: true }],
	])('keeps a loss that spans %s a retry', (_label, extra) => {
		const lines = [
			...refused(0),
			prompted(RETRY_SECONDS, extra),
			...succeeded(SECOND_RETRY_SECONDS),
		]

		expect(loss_of(lines)).toStrictEqual(loss(1, LOST_MS))
	})

	it('counts no prompt before the refusal against it', () => {
		const lines = [prompted(0), ...refused(1), ...succeeded(SECOND_RETRY_SECONDS)]

		expect(loss_of(lines)?.waited_ms).toBe(0)
	})
})

describe('rule_refusal_loss.render', () => {
	it('lists the refusing rules largest loss first', () => {
		const losses = new Map([
			['small', loss(1, RETRY_SECONDS * MS_PER_SECOND)],
			['large', loss(2, SECOND_RETRY_SECONDS * MS_PER_SECOND * 2)],
		])
		const lines = rule_refusal_loss.render(losses, WIDTH)?.split('\n') ?? []

		expect(lines.map((line) => line.split(' ', 1)[0])).toStrictEqual(['refusal', 'large', 'small'])
	})

	it('shows the loss split into retry and wait minutes', () => {
		const minute_ms = SECONDS_PER_MINUTE * MS_PER_SECOND
		const losses = new Map([['split', loss(1, 3 * minute_ms, 2 * minute_ms)]])

		expect(rule_refusal_loss.render(losses, WIDTH)).toContain('lost 3 min (retry 1 / wait 2)')
	})

	it('returns undefined when no rule refused', () => {
		expect(rule_refusal_loss.render(new Map(), WIDTH)).toBeUndefined()
	})
})
