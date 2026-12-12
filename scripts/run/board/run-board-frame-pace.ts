// The pace of a live `run:board`'s frames: the least time between two, the most frames a second that
// allows, and the frames a late one cost — read by the frame loop that keeps the pace
// (`run-board-frame-loop.ts`) and by the live rate that says how well it was kept
// (`run-board-timing-frames.ts`).

import { run_board_theme_host_state } from './theme/host/run-board-theme-host-state'

const { CLOCK_GRAIN_MS } = run_board_theme_host_state

// The setting the board's frame ceiling is read from, in frames a second; a served page is handed the
// server's (`run-board-serve-page.ts`), so a browser and the terminal board keep one ceiling.
const MAX_FPS_ENV = 'JOSH_BOARD_MAX_FPS'
// Unset or unreadable: 125 frames a second, a frame each eight milliseconds — an effect moving between
// theme ticks then draws at 120, a tick spaced evenly into six (`run-board-theme-layer.ts` →
// `moving_step`), as a 120 Hz display shows.
const DEFAULT_FPS = 125
const MS_PER_SECOND = 1000

// The ceiling `environment` sets: any positive number of frames a second, a fraction kept; else the
// default, as an unreadable board setting is.
function max_fps_of(environment: NodeJS.ProcessEnv): number {
	const fps = Number(environment[MAX_FPS_ENV] ?? '')

	return Number.isFinite(fps) && fps > 0 ? fps : DEFAULT_FPS
}

// joshuafolkken/kit#8825: no frame follows the last sooner than `MIN_FRAME_MS` — the board's frame
// ceiling, read once as the board starts and stated here alone: everything paced by it reads it, so a
// higher or lower ceiling is this one setting. Its frame time keeps its fraction, as a ceiling of 120
// gives: the loop's sleeps and its even spacing take one as they are.
const MAX_FPS = max_fps_of(process.env)
const MIN_FRAME_MS = MS_PER_SECOND / MAX_FPS
// The whole frames a second a board that is never late could draw.
const CEILING_FPS = Math.floor(MAX_FPS)

// The ceiling in force: the configured one, until demo mode's ceiling key or a served page's menu steps
// it (`run-board-demo-switches.ts`), which then holds for the life of the board. The frames' pace reads it as each frame is planned — the frame loop's floor,
// the theme layer's spacing, the live rate — so a switch shows on the next frame; `MAX_FPS`,
// `MIN_FRAME_MS` and `CEILING_FPS` stay the configured ceiling's.
const ceiling = { fps: MAX_FPS }

function max_fps(): number {
	return ceiling.fps
}

// The least time between two frames under the ceiling in force.
function least_frame_ms(): number {
	return MS_PER_SECOND / ceiling.fps
}

// The moment a change due at `change_ms` is drawn, the last frame planned for `last_ms`: no sooner than a
// frame's time under the ceiling in force after it, unless that floor passes the change by no more than
// the clock's grain (`run-board-theme-host-state.ts` → `CLOCK_GRAIN_MS`) — then at the change itself. A
// frame time with a fraction (a ceiling of 120 or 144) sums to no exact moment: added to a frame planned
// a whole number of frames before a tick boundary, it lands a hair past the boundary, and the tick's
// frame would be drawn after the moment it shows.
function paced(change_ms: number, last_ms: number): number {
	const floor_ms = last_ms + least_frame_ms()

	return floor_ms - change_ms <= CLOCK_GRAIN_MS ? change_ms : floor_ms
}

// The whole frames a second a board never late could draw under the ceiling in force.
function ceiling_fps(): number {
	return Math.floor(ceiling.fps)
}

// The ceiling in force set to `fps`; the configured one where none is given.
function set_max_fps(fps = MAX_FPS): void {
	ceiling.fps = fps
}

// The whole frames a frame drawn `late_ms` past its due moment cost: none under one frame's time, so a
// timer's jitter costs nothing and a stall costs every frame it ran over. A frame's time is the
// ceiling's in force, or a longer one where the screen cannot show frames that often (a browser's
// display).
function lost_frames(late_ms: number, frame = least_frame_ms()): number {
	return Math.max(0, Math.floor(late_ms / frame))
}

const run_board_frame_pace = {
	CEILING_FPS,
	MAX_FPS,
	MAX_FPS_ENV,
	MIN_FRAME_MS,
	MS_PER_SECOND,
	ceiling_fps,
	least_frame_ms,
	lost_frames,
	max_fps,
	paced,
	set_max_fps,
}

export { run_board_frame_pace }
