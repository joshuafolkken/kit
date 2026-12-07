import { describe, expect, it } from 'vitest'
import { run_board_demo_typed, type DemoSamples } from './run-board-demo-typed'
import { run_board_labels } from './run-board-labels'
import { run_board_row_key, type KeySection } from './run-board-row-key'
import { run_board_theme_host_sample } from './theme/host/run-board-theme-host-sample'
import { run_board_theme_host_state } from './theme/host/run-board-theme-host-state'
import { run_board_theme_run } from './theme/run-board-theme-run'

// Demo mode's NOTICE, PROGRESS and ROW on the board in no theme: the samples drawn where the real board
// draws each, keyed afresh by the moment their key was pressed, so each press types again — and only
// where the board types rows (smoothness on).

const { notice_of, now_of, samples_of, shown, with_shown } = run_board_demo_typed
const { NOTICE_ISSUE } = run_board_theme_host_sample
const { TICK_MS } = run_board_theme_host_state
const { NOW_ICONS, WORDS } = run_board_labels
const ORIGIN_MS = 5000
const START = 40
const PROGRESS_WORDS = 'checking the gate'
const NOW_SHOWN = 'now:b#demo40'
const SAMPLES: DemoSamples = {
	notice: { start: START, text: `${NOTICE_ISSUE} merged` },
	progress: { start: START, text: PROGRESS_WORDS },
	row: { start: START, text: 'row' },
	origin_ms: ORIGIN_MS,
}

// A line keyed in `section` by `id`, its words `words`.
function keyed(section: KeySection, id: string, words: string): string {
	return run_board_row_key.keyed(section, id, words)
}

describe('run_board_demo_typed.samples_of', () => {
	it('reads demo mode’s first message of each channel on a board in no theme', () => {
		const run = run_board_theme_run.run_of('', () => undefined)

		run_board_theme_run.enter_demo(run)

		expect(samples_of(run)).toStrictEqual({
			notice: undefined,
			progress: undefined,
			row: undefined,
			origin_ms: undefined,
		})
	})

	it('reads none in a theme, which draws its own, or out of demo mode', () => {
		const themed = run_board_theme_run.run_of('wopr', () => undefined)

		run_board_theme_run.enter_demo(themed)

		expect(samples_of(themed)).toBeUndefined()
		expect(samples_of(run_board_theme_run.run_of('', () => undefined))).toBeUndefined()
	})
})

describe('run_board_demo_typed.notice_of', () => {
	it('makes the sample an alert notice of its issue at the moment its key was pressed', () => {
		expect(notice_of(SAMPLES, true)).toStrictEqual({
			cause: { cue: 'alert', issue: Number(NOTICE_ISSUE.slice(1)), word: 'merged' },
			is_repeat: false,
			at_ms: ORIGIN_MS + START * TICK_MS,
		})
	})

	it('makes none with smoothness off, or with no NOTICE playing', () => {
		expect(notice_of(SAMPLES, false)).toBeUndefined()
		expect(notice_of({ ...SAMPLES, notice: undefined }, true)).toBeUndefined()
	})
})

describe('run_board_demo_typed.now_of', () => {
	it('draws the sample progress words in the real line’s operation icon and legend', () => {
		expect(now_of(SAMPLES, true)).toStrictEqual({
			icon: NOW_ICONS.operation,
			legend: WORDS.operation,
			age_ms: 0,
			text: PROGRESS_WORDS,
		})
	})

	it('draws none with smoothness off, so the board draws its own', () => {
		expect(now_of(SAMPLES, false)).toBeUndefined()
	})
})

describe('run_board_demo_typed.shown', () => {
	const LINES = [
		keyed('notice', 'a', 'old notice'),
		keyed('now', 'b', 'old now'),
		keyed('lanes', '1', 'lane'),
	]

	it('keys each sample’s line afresh by its press, the others as they were', () => {
		const out = shown(LINES, { ...SAMPLES, progress: undefined })
		const keys = out.map((line) => run_board_row_key.split_key(line).key)

		expect(keys).toStrictEqual(['notice:a#demo40', 'now:b', 'lanes:1#demo40'])
		expect(shown(LINES, SAMPLES).map((line) => run_board_row_key.split_key(line).key)).toContain(
			NOW_SHOWN,
		)
	})

	it('leaves the lines as they were out of demo mode', () => {
		expect(shown(LINES, undefined)).toStrictEqual(LINES)
	})
})

describe('run_board_demo_typed.with_shown', () => {
	it('counts known every key made here, and no other', () => {
		const known = with_shown(new Set(['lanes:2']), [NOW_SHOWN, 'now:c'])

		expect([...known]).toStrictEqual(['lanes:2', NOW_SHOWN])
	})
})
