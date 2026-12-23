import path from 'node:path'
import { test_related_deferred } from '#scripts/test/test-related-deferred'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it, vi } from 'vitest'
import { gate_labels } from './gate-labels'
import { gate_report, type GateStepResult } from './gate-report'

// joshuafolkken/kit#3903: a reused check prints when it last passed, never a duration it did not run.
// Kept apart from `gate-report.test.ts` because it writes a log file and captures stdout.

const make_directory = temporary_directory('suite')
const scratch = make_directory('gate-report-reused-test-')
const TAKEN_AT = '2026-10-16T01:02:03.000Z'
const DEFERRED_COUNT = 4
const { UNIT_LABEL } = gate_labels

describe('report_gate_steps — a reused check', () => {
	it('says the check was reused and when its record was taken', () => {
		const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
		const reused = {
			label: 'lint',
			command: 'josh lint',
			exit_code: 0,
			output: '',
			elapsed_ms: 0,
			reused_at: TAKEN_AT,
		}
		const report = { is_verbose: false, log_path: path.join(scratch, 'gate.log'), elapsed_ms: 1 }

		gate_report.report_gate_steps([reused], report)

		const printed = write.mock.calls.map(([chunk]) => String(chunk)).join('')

		write.mockRestore()
		expect(printed).toContain(
			`lint (pnpm josh lint) reused — inputs unchanged since it passed at ${TAKEN_AT}`,
		)
	})
})

// joshuafolkken/kit#10077: a passed unit step whose body is withheld still prints the deferred count.
const DEFERRED_NOTE = test_related_deferred.note_of(DEFERRED_COUNT) ?? ''

function passed_saying(label: string, output: string): GateStepResult {
	return { label, command: 'josh test:unit', exit_code: 0, output, elapsed_ms: 1 }
}

function printed_for(result: GateStepResult): string {
	const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
	const report = { is_verbose: false, log_path: path.join(scratch, 'gate.log'), elapsed_ms: 1 }

	gate_report.report_gate_steps([result], report)
	const printed = write.mock.calls.map(([chunk]) => String(chunk)).join('')

	write.mockRestore()

	return printed
}

describe('report_gate_steps — the deferred count', () => {
	it('prints the mark line from a passed unit step output', () => {
		const output = `many lines\n${DEFERRED_NOTE}\n Tests  9 passed`

		expect(printed_for(passed_saying(UNIT_LABEL, output))).toContain(DEFERRED_NOTE)
	})

	it('prints the note a reused unit step carries', () => {
		const reused = {
			...passed_saying(UNIT_LABEL, ''),
			reused_at: TAKEN_AT,
			deferred_note: DEFERRED_NOTE,
		}

		expect(printed_for(reused)).toContain(DEFERRED_NOTE)
	})

	it('prints no extra line when nothing was deferred', () => {
		expect(printed_for(passed_saying(UNIT_LABEL, 'Tests  9 passed'))).not.toContain(
			test_related_deferred.DEFERRED_MARK,
		)
	})
})
