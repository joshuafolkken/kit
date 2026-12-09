import { run_board_demo_keys } from './run-board-demo-keys'
import { run_board_frame_pace } from './run-board-frame-pace'
import { run_board_sound_codec_reverb } from './sound/run-board-sound-codec-reverb'
import { run_board_theme_run, type ThemeRun } from './theme/run-board-theme-run'

// Demo mode's switches (`run-board-demo-keys.ts`), each played alone — what plays plays on, its sound
// too — and the board redrawn at once in the new pace: `f` turns the effects' motion between ticks off
// and on (`ThemeRun.is_smooth`); `c` steps the frame ceiling (`run-board-frame-pace.ts` → `set_max_fps`)
// through its stops — the configured one, a common display's 60, and 20, one frame a theme tick — and
// back to the first, so frame rates compare live; `r`, on the codec, steps its reverb's strength
// (`run-board-sound-codec-reverb.ts`). Leaving demo mode leaves the ceiling as it was
// stepped. A served page's menu steps the same ceiling by the same switch, in demo mode or out of it
// (`run-board-theme-keys.ts` → `controlled`).

const { CEILING_KEY, REVERB_KEY, SMOOTH_KEY } = run_board_demo_keys
const { REVERB_THEME, step_reverb } = run_board_sound_codec_reverb
const { MAX_FPS, max_fps, set_max_fps } = run_board_frame_pace
const DISPLAY_FPS = 60
const TICK_FPS = 20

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
function step_redrawn(run: ThemeRun): void {
	set_max_fps(next_ceiling(max_fps()))
	run_board_theme_run.switched(run)
}

// `r`: on the codec, its reverb stepped to its next strength, the board redrawn at once so the footer
// lights it; the OPENING and the ENDING played next are under it.
function reverb_stepped(run: ThemeRun): void {
	if (run.value !== REVERB_THEME) return
	step_reverb()
	run_board_theme_run.switched(run)
}

const SWITCHES: ReadonlyMap<string, (run: ThemeRun) => void> = new Map([
	[SMOOTH_KEY, run_board_theme_run.toggle_smooth],
	[CEILING_KEY, step_redrawn],
	[REVERB_KEY, reverb_stepped],
])

// What a switch key switches on a run, none for any other key.
function switch_of(key: string): ((run: ThemeRun) => void) | undefined {
	return SWITCHES.get(key)
}

// Whether the ceiling in force is another than the configured one, as the footer and the served
// page's button light the ceiling key.
function is_switched_ceiling(): boolean {
	return max_fps() !== MAX_FPS
}

const run_board_demo_switches = {
	ceiling_stops,
	is_switched_ceiling,
	max_fps,
	next_ceiling,
	switch_of,
}

export { run_board_demo_switches }
