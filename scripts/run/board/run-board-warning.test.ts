import { stripVTControlCharacters } from 'node:util'
import { describe, expect, it } from 'vitest'
import { run_board_labels } from './run-board-labels'
import { run_board_warning } from './run-board-warning'

// The line a frame says a failure on: only for a read that failed, its minute and why, the reason cut
// so it never pushes the line past its pane.

const FAILED_MS = Date.parse('2026-10-08T09:15:00.000Z')
const LONG_REASON = 'x'.repeat(100)
const REASON_LIMIT = 40

function seen(line: string | undefined): string | undefined {
	return line === undefined ? undefined : stripVTControlCharacters(line)
}

describe('run_board_warning.warning_of', () => {
	it('says nothing of a read that did not fail', () => {
		expect(run_board_warning.warning_of('plan', undefined, 'why')).toBeUndefined()
	})

	it('says the read, its minute and why it failed', () => {
		const minute = run_board_labels.minute_of(FAILED_MS)

		expect(seen(run_board_warning.warning_of('plan', FAILED_MS, 'gh failed'))).toBe(
			`${run_board_labels.HEADER_ICONS.warning} plan ${minute} gh failed`,
		)
		expect(seen(run_board_warning.warning_of('plan', FAILED_MS, ''))).toBe(
			`${run_board_labels.HEADER_ICONS.warning} plan ${minute}`,
		)
	})

	it('cuts a long reason to its limit', () => {
		const line = seen(run_board_warning.warning_of('plan', FAILED_MS, LONG_REASON)) ?? ''

		expect(line.length).toBeLessThan(LONG_REASON.length)
		expect(line).not.toContain('x'.repeat(REASON_LIMIT + 1))
	})
})
