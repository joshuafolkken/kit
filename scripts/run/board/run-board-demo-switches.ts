import { run_board_demo_keys } from './run-board-demo-keys'
import { run_board_frame_pace } from './run-board-frame-pace'
import { run_board_theme_host_flash } from './run-board-theme-host-flash'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'

// Demo mode's switches (`run-board-demo-keys.ts`), each played alone — what plays plays on, its sound
// too — and the board redrawn at once in the new pace: `f` turns the effects' motion between ticks off
// and on (`ThemeRun.is_smooth`); `c` steps the frame ceiling (`run-board-frame-pace.ts` → `set_max_fps`)
// through its stops — the configured one, a common display's 60, and 20, one frame a theme tick — and
// back to the first, so frame rates compare live; `v` lets the NOTICE's flashes fade out across their
// lit ticks (`run-board-theme-host-flash.ts`), so the fade compares live against the hard blink. Leaving
// demo mode turns the fade off and puts the configured ceiling back where `c` set the ceiling in force
// (`leave`). A served page's menu steps the same ceiling, in demo mode or out of it (`step_kept`): one
// ceiling, the last step wins, and a step from the menu is not undone by leaving demo mode.

const { CEILING_KEY, FADE_KEY, SMOOTH_KEY } = run_board_demo_keys
const { MAX_FPS, max_fps, set_max_fps } = run_board_frame_pace
const { is_fade_on, set_fade } = run_board_theme_host_flash
const DISPLAY_FPS = 60
const TICK_FPS = 20
// Whether `c` set the ceiling in force, so leaving demo mode puts the configured one back.
const stepped = { by_key: false }

// The frame ceilings `c` steps through, in order: the configured one first, each once.
function ceiling_stops(): Array<number> {
	return [...new Set([MAX_FPS, DISPLAY_FPS, TICK_FPS])]
}

// The ceiling after `fps` among the stops, back to the first after the last; the first for one not
// among them.
function next_ceiling(fps: number): number {
	const stops = ceiling_stops()

	return stops[(stops.indexOf(fps) + 1) % stops.length] ?? MAX_FPS
}

// `c`: the ceiling in force stepped to its next stop, the board redrawn at once.
function step_ceiling(run: ThemeRun): void {
	set_max_fps(next_ceiling(max_fps()))
	stepped.by_key = true
	run_board_theme_run.switched(run)
}

// A served page's menu: the ceiling in force stepped to its next stop and kept past demo mode; the
// frames take it as each is planned.
function step_kept(): void {
	set_max_fps(next_ceiling(max_fps()))
	stepped.by_key = false
}

// `v`: the flashes' fade switched on or off, the board redrawn at once.
function toggle_fade(run: ThemeRun): void {
	set_fade(!is_fade_on())
	run_board_theme_run.switched(run)
}

const SWITCHES: ReadonlyMap<string, (run: ThemeRun) => void> = new Map([
	[SMOOTH_KEY, run_board_theme_run.toggle_smooth],
	[CEILING_KEY, step_ceiling],
	[FADE_KEY, toggle_fade],
])

// What a switch key switches on a run, none for any other key.
function switch_of(key: string): ((run: ThemeRun) => void) | undefined {
	return SWITCHES.get(key)
}

// Demo mode left: the configured ceiling in force again where `c` set the one in force, the flashes'
// fade off.
function leave(): void {
	if (stepped.by_key) set_max_fps()
	stepped.by_key = false
	set_fade()
}

// Whether the ceiling in force is another than the configured one, as the footer and the served
// page's button light the ceiling key.
function is_switched_ceiling(): boolean {
	return max_fps() !== MAX_FPS
}

const run_board_demo_switches = {
	ceiling_stops,
	is_fade_on,
	is_switched_ceiling,
	leave,
	max_fps,
	next_ceiling,
	step_kept,
	switch_of,
}

export { run_board_demo_switches }
