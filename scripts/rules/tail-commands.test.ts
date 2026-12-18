import { run_cut_report } from '#scripts/run/cut/run-cut-report'
import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { describe, expect, it } from 'vitest'
import { pre_gate_cut } from './pre-gate-cut'
import { tail_commands } from './tail-commands'

// joshuafolkken/kit#3936: the `Stop` hook reads a relaunched cut off the turn as a `run:cut` call
// answered by the marker, since the successor's resume may already have cleared the cut record.
const { BRANCH } = time_transcript_fixture
const { RELAUNCHED_CUT_MARKER } = run_cut_report
const RELAUNCHED = `${RELAUNCHED_CUT_MARKER}\ncut`
const CUT = 'pnpm josh run:cut 3223'
const RESUME = 'pnpm josh run:cut --resume 3223'

function call(command: string, answer: string): string {
	return [
		time_transcript_fixture.josh_call_line(1, BRANCH, command, 'call-1'),
		time_transcript_fixture.result_line(2, BRANCH, 'call-1', answer),
	].join('\n')
}

function relaunched(text: string): boolean {
	return tail_commands.answered(text, pre_gate_cut.takes_the_cut, RELAUNCHED_CUT_MARKER)
}

describe('tail_commands.answered — a relaunched cut', () => {
	it('reads a cut of either phase whose own result printed the marker', () => {
		expect(
			relaunched(call('pnpm josh run:cut --impl 3223 --handoff /tmp/h.json', RELAUNCHED)),
		).toBe(true)
		expect(relaunched(call(CUT, RELAUNCHED))).toBe(true)
	})

	it('does not read the held cut, which prints no marker', () => {
		expect(relaunched(call('pnpm josh run:cut --impl 3223', 'cut'))).toBe(false)
	})

	it('does not read the marker printed by any other call', () => {
		expect(relaunched(call(`grep -rn ${RELAUNCHED_CUT_MARKER} scripts`, RELAUNCHED))).toBe(false)
		expect(relaunched(call(RESUME, RELAUNCHED))).toBe(false)
	})

	it('reads an empty or unparsable text as no answer', () => {
		expect(relaunched('')).toBe(false)
		expect(relaunched('not json')).toBe(false)
	})
})

function succeeded(text: string): ReadonlyArray<string> {
	return tail_commands.succeeded(text, pre_gate_cut.takes_the_cut)
}

function failed_call(body: string): string {
	return [
		time_transcript_fixture.josh_call_line(1, BRANCH, CUT, 'call-1'),
		time_transcript_fixture.error_result_line(2, BRANCH, 'call-1', body),
	].join('\n')
}

describe('tail_commands.succeeded — the calls whose own result ran', () => {
	it('keeps a call its result answered without an error', () => {
		expect(succeeded(call(CUT, 'cut'))).toStrictEqual([CUT])
	})

	it.each([
		['refused by a hook', 'PreToolUse:Bash hook error: ⛔ implementation-phase cut: take it'],
		['failed', 'exit 1'],
	])('leaves out a call %s', (_name, body) => {
		expect(succeeded(failed_call(body))).toStrictEqual([])
	})

	it('leaves out a call with no result yet, and any other command', () => {
		expect(
			succeeded(time_transcript_fixture.josh_call_line(1, BRANCH, CUT, 'call-1')),
		).toStrictEqual([])
		expect(succeeded(call(RESUME, 'ok'))).toStrictEqual([])
	})
})
