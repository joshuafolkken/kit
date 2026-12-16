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

function loss(refusals: number, lost_ms: number): RefusalLoss {
	return { refusals, recovered: refusals, lost_ms, lost_trips: refusals }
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
			lost_trips: 0,
		})
	})

	it('keeps the loss open across a repeated refusal before the recovery', () => {
		const lines = [...refused(0), ...refused(RETRY_SECONDS), ...succeeded(SECOND_RETRY_SECONDS)]

		expect(loss_of(lines)).toStrictEqual(loss(2, SECOND_RETRY_SECONDS * MS_PER_SECOND))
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

	it('returns undefined when no rule refused', () => {
		expect(rule_refusal_loss.render(new Map(), WIDTH)).toBeUndefined()
	})
})
