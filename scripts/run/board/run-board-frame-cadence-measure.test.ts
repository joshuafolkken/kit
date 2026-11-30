import { afterEach, beforeEach, describe, it, vi } from 'vitest'
import { run_board_cells } from './run-board-cells'
import { run_board_frame_loop, type FrameScreen } from './run-board-frame-loop'
import { run_board_layer } from './run-board-layer'
import { run_board_spin } from './run-board-spin'
import type { SpinPorts, Turning } from './run-board-spin-turn'
import { run_board_theme_events } from './run-board-theme-events'
import { run_board_theme_layout } from './run-board-theme-layout'
import { run_board_theme_registry } from './run-board-theme-registry'
import { run_board_theme_roles } from './run-board-theme-roles'
import { run_board_theme_run, type ThemeValue } from './run-board-theme-run'
import { run_board_theme_stress_fixture } from './run-board-theme-stress-fixture'
import { run_board_timing_frames } from './run-board-timing-frames'
import { run_board_type_rows } from './run-board-type-rows'
import { run_board_web_clock } from './run-board-web-clock'

// TEMPORARY measurement (board-smooth): frames per second of the demo IDLE effect in the browser path.

const START_MS = 1_000_337
const SECONDS = 6

interface Rec {
	at: number
	now: number
	due: number
	until: number
	written: boolean
	reason: string
	second: number
}

interface Display {
	name: string
	period: number
	jitter: number
	lag: number
}

const DISPLAYS: Array<Display> = [
	{ name: '60Hz', period: 1000 / 60, jitter: 0, lag: 0 },
	{ name: '60Hz+lag2', period: 1000 / 60, jitter: 0, lag: 2 },
	{ name: '120Hz', period: 1000 / 120, jitter: 0, lag: 0 },
	{ name: '120Hz+lag1', period: 1000 / 120, jitter: 0, lag: 1 },
	{ name: 'jitter60', period: 1000 / 60, jitter: 4, lag: 1 },
	{ name: 'jitter120', period: 1000 / 120, jitter: 2, lag: 1 },
	{ name: 'node', period: -1, jitter: 0, lag: 0 },
]

async function node_sleep(ms: number): Promise<void> {
	await new Promise<void>((resolve) => {
		setTimeout(resolve, ms)
	})
}

function noise(k: number): number {
	const x = Math.sin(k * 12.9898) * 43_758.5453

	return x - Math.floor(x)
}

function stub_display(display: Display): void {
	if (display.period <= 0) {
		vi.stubGlobal('requestAnimationFrame', () => 0)

		return
	}

	vi.stubGlobal('requestAnimationFrame', (callback: (at: number) => void) => {
		const now = performance.now()
		const k = Math.floor(now / display.period) + 1
		const at = k * display.period + (noise(k) - 0.5) * 2 * display.jitter
		const fire = Math.max(at, now) + display.lag

		setTimeout(
			() => {
				callback(at)
			},
			Math.ceil(fire - now),
		)

		return 0
	})
}

async function measure(value: ThemeValue, display: Display): Promise<Array<Rec>> {
	const { cells, view, size } = run_board_theme_stress_fixture.stress_board(
		run_board_theme_stress_fixture.SMALLEST,
	)
	const layout = run_board_theme_layout.layout_of(view, run_board_theme_roles.grid_of(cells), size)
	const run = run_board_theme_run.run_of(value, run_board_theme_registry.factory_of)

	run_board_theme_run.end_part(run)
	run.demo = {
		timeline: run_board_theme_events.demo_timeline('i', layout?.row_text ?? '', 0),
		entered: value,
	}
	const recs: Array<Rec> = []
	const state = { due: 0, until: 0, start: true, last_at: 0, second: 0 }
	const ports: SpinPorts = {
		now: Date.now,
		sleep: display.period < 0 ? node_sleep : run_board_web_clock.sleep,
		write: () => {
			state.written = true
		},
		size: () => size,
		theme: value === '' ? undefined : value,
		theme_run: run,
		repaint: run.repaint,
		time_wake: (due) => {
			state.due = due
		},
		time_draw: (_kind, draw) => {
			const now = Date.now()
			const at = state.start ? now : Math.max(now, state.due)

			state.written = false
			const result = draw()
			const origin = run.origin_ms ?? 0
			let reason = 'check'

			if (state.start) reason = 'start'
			else if (state.due === state.until) reason = 'end'
			else if ((state.due - origin) % 50 === 0) reason = 'tick'
			else if (state.due === state.last_at + 16) reason = 'floor'
			recs.push({
				at,
				now,
				due: state.due,
				until: state.until,
				written: state.written,
				reason,
				second: state.second,
			})
			state.start = false
			state.last_at = at

			return result
		},
	} as SpinPorts
	const turning: Turning = { ...view, typing: run_board_type_rows.NO_TYPING }
	const screen: FrameScreen = {
		base: '',
		base_cells: cells,
		front: run_board_cells.cells_of(size),
	}

	async function seconds(left: number): Promise<void> {
		if (left === 0) return
		state.until = run_board_layer.boundary_after(Date.now(), 1000)
		state.second += 1
		state.start = true
		await run_board_spin.spin_to_second(turning, ports, screen)
		await seconds(left - 1)
	}

	const done = seconds(SECONDS)

	await vi.advanceTimersByTimeAsync(SECONDS * 1000 + 1000)
	await done

	return recs
}

function summary(recs: Array<Rec>): string {
	const by = new Map<number, Array<Rec>>()

	for (const rec of recs) by.set(rec.second, [...(by.get(rec.second) ?? []), rec])
	const rows: Array<string> = []

	for (const [second, list] of by) {
		if (second === 1 || second === SECONDS) continue
		const reasons = new Map<string, number>()

		for (const rec of list) reasons.set(rec.reason, (reasons.get(rec.reason) ?? 0) + 1)
		rows.push(
			`${String(list.length)}/${String(list.filter((r) => r.written).length)}w/${String(list.filter((r) => !r.written).length)}e/${String(list.filter((r) => r.at >= r.until).length)}over [${[...reasons].map(([k, v]) => `${k}:${String(v)}`).join(' ')}]`,
		)
	}

	return rows.join(' | ')
}

beforeEach(() => {
	vi.useFakeTimers({
		toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'],
	})
	vi.setSystemTime(START_MS)
	run_board_timing_frames.reset_live()
})

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

describe('measure', () => {
	it('prints', async () => {
		const lines: Array<string> = []

		for (const value of run_board_theme_run.THEME_VALUES) {
			for (const display of DISPLAYS) {
				vi.setSystemTime(START_MS)
				stub_display(display)
				const recs = await measure(value, display)

				lines.push(`${value || 'none'} ${display.name}: ${summary(recs)}`)

				if ((value === 'wopr' || value === '') && display.name === 'jitter60') {
					lines.push(
						recs
							.filter((rec) => rec.second === 3)
							.map(
								(rec) =>
									`at${String(rec.at % 1000)}/now${String(rec.now % 1000)}/due${String(rec.due % 1000)}:${rec.reason}${rec.written ? '' : '(empty)'}`,
							)
							.join(' '),
					)
				}
			}
		}

		console.log(lines.join('\n'))
	}, 120_000)
})
