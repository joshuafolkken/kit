import type { DemoKey } from './host/run-board-theme-host-sample'
import type { PartName, ThemeTimeline } from './host/run-board-theme-host-types'
import { run_board_theme_events } from './run-board-theme-events'
import { run_board_theme_notice_sound } from './run-board-theme-notice-sound'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'

// Demo mode's effects started as their sounds are ready: a demo key's event or part takes the path the
// board's own do (`run-board-sound-wait.ts`). A ROW's or a PROGRESS's sound the store lacks, or a part's,
// is asked of the preparer, and the effect starts once it answers — its picture and its sound together,
// on the first frame drawn after the answer (`release`); its own timeline is the same, from that frame.
// One whose sound is at hand starts as the key is pressed, as it always did; on a board with no preparer
// the ask fails as it is made, and the effect starts, silent, on the next frame. A key pressed meanwhile replaces the effect waiting, as it replaces one playing; leaving demo mode
// drops it.

const { demo_timeline } = run_board_theme_events
const { part_ms, play_part, time_at } = run_board_theme_run
const { started_of } = run_board_theme_notice_sound
const WAITED_KINDS = ['row', 'progress'] as const

type Check = () => boolean

// The checks of the sounds `timeline`'s `kind` events wait on; none where none waits.
function kind_checks(
	run: ThemeRun,
	timeline: ThemeTimeline,
	kind: (typeof WAITED_KINDS)[number],
): Array<Check> {
	return timeline[kind].flatMap((message) => {
		const { letters, text } = started_of(message)

		return run.waits?.wait_event?.(kind, letters, text) ?? []
	})
}

async function settled(waiting: Promise<unknown>, state: { is_settled: boolean }): Promise<void> {
	await waiting
	state.is_settled = true
}

// A part's wait as a check: none where it waits on nothing.
function part_checks(waiting: Promise<unknown> | undefined): Array<Check> {
	if (waiting === undefined) return []
	const state = { is_settled: false }

	void settled(waiting, state)

	return [() => state.is_settled]
}

// `start` run at once, at `now_ms`, where nothing waits; else kept until every check is true, in
// place of any effect still waiting.
function waited(
	run: ThemeRun,
	checks: ReadonlyArray<Check>,
	start: (at_ms: number) => void,
	now_ms: number,
): void {
	const { demo } = run

	if (demo === undefined) return
	demo.waiting =
		checks.length === 0 ? undefined : { is_answered: () => checks.every((check) => check()), start }
	if (demo.waiting === undefined) start(now_ms)
}

// A demo key's `press` kept, under the preparing mark, while the shown theme's showing is still to be
// made ready — a slot just picked in the codec's sound demo (`run-board-sound-showing.ts` →
// `showing_key`), whose own sounds a press would otherwise skip — then pressed afresh, its own sounds
// waited for from there; pressed at once where it is ready.
function after_showing(run: ThemeRun, press: (at_ms: number) => void, now_ms: number): void {
	function is_first(): boolean {
		return run.waits?.is_first_showing?.() === true
	}

	waited(run, is_first() ? [() => !is_first()] : [], press, now_ms)
}

// The demo's event `key`, over `row_text` for a ROW, from the moment it starts — the key's, or its
// sound's answer's; any part playing cut as it starts.
function event_pressed(run: ThemeRun, key: DemoKey, row_text: string, now_ms: number): void {
	function timeline_from(at_ms: number): ThemeTimeline {
		return demo_timeline(key, row_text, time_at(run, at_ms))
	}

	const timeline = timeline_from(now_ms)
	const checks = WAITED_KINDS.flatMap((kind) => kind_checks(run, timeline, kind))

	waited(
		run,
		checks,
		(at_ms) => {
			if (run.demo !== undefined) run.demo.timeline = timeline_from(at_ms)
			run.part = undefined
		},
		now_ms,
	)
}

// The opening or the ending, played once through from the moment it starts.
function part_pressed(run: ThemeRun, name: PartName, now_ms: number): void {
	const checks = part_checks(run.waits?.wait_part?.(name, part_ms(run, name)))

	waited(
		run,
		checks,
		(at_ms) => {
			play_part(run, name, at_ms, true)
		},
		now_ms,
	)
}

// `s` `a` `d` `w`: the demo's event `key` pressed once the showing is ready.
function event(run: ThemeRun, key: DemoKey, row_text: string, now_ms: number): void {
	after_showing(
		run,
		(at_ms) => {
			event_pressed(run, key, row_text, at_ms)
		},
		now_ms,
	)
}

// `q` `e`: the opening or the ending pressed once the showing is ready.
function part(run: ThemeRun, name: PartName, now_ms: number): void {
	after_showing(
		run,
		(at_ms) => {
			part_pressed(run, name, at_ms)
		},
		now_ms,
	)
}

// The effect waiting started on the frame drawn at `at_ms`, once its sound is answered.
function release(run: ThemeRun, at_ms: number): void {
	const { demo } = run
	const waiting = demo?.waiting

	if (demo === undefined || !waiting?.is_answered()) return
	demo.waiting = undefined
	waiting.start(at_ms)
}

const run_board_theme_demo_held = { event, part, release }

export { run_board_theme_demo_held }
