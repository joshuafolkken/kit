import { run_board_fit } from '#scripts/run/board/run-board-fit'
import type { ThroughputRow } from '#scripts/run/board/run-board-throughput'
import { describe, expect, it } from 'vitest'
import { run_board_render_throughput } from './run-board-render-throughput'

// The frame ceiling in force on the throughput rule, after its label: `125 fps` — the configured one,
// one demo mode's `c` stepped to, or a fraction kept — dropped where the rule cannot give up its cells
// before the first column label, and leading the folded section's summary.

const { throughput_part } = run_board_render_throughput
const HOUR = 3_600_000
const ROWS: ReadonlyArray<ThroughputRow> = [
	{
		label: '24h',
		cells: Array.from({ length: 24 }, () => ({
			start_ms: 0,
			end_ms: HOUR,
			done: 2,
			active_ms: HOUR,
		})),
		active_ms: 17 * HOUR,
		done: 76,
		per_hour: 4.4,
		peak: { done: 7, per_hour: 7 },
		now: 3,
	},
]
// A ceiling whose mark is as long as a number's text runs, past the rule's room before its first label.
const TOO_LONG_FPS = -1 / 3e300

function rule_of(fps: number | undefined): string {
	return throughput_part(ROWS, false, undefined, fps)?.head[1] ?? ''
}

describe('run_board_render_throughput — the frame ceiling’s mark', () => {
	it.each([125, 60, 144, 59.94])('marks a ceiling of %d after the label, as it is', (fps) => {
		expect(rule_of(fps)).toContain(` ${String(fps)} fps `)
	})

	it('keeps the rule’s width and every column label where it marks the ceiling', () => {
		const marked = rule_of(125)
		const plain = rule_of(undefined)

		expect(run_board_fit.width_of(marked)).toBe(run_board_fit.width_of(plain))
		expect(marked.slice(marked.indexOf('/h'))).toBe(plain.slice(plain.indexOf('/h')))
	})

	it('drops the mark where no ceiling is given or the rule is too short to hold it', () => {
		expect(rule_of(undefined)).not.toContain('fps')
		expect(rule_of(TOO_LONG_FPS)).toBe(rule_of(undefined))
	})

	it('leads the folded summary with the mark', () => {
		expect(throughput_part(ROWS, false, undefined, 125)?.summary).toMatch(/^125 fps · 24h /u)
		expect(throughput_part(ROWS, false, undefined, TOO_LONG_FPS)?.summary).toMatch(/^24h /u)
	})
})
