// The pace of a live `run:board`'s frames: the least time between two, the most frames a second that
// allows, and the frames a late one cost — read by the frame loop that keeps the pace
// (`run-board-frame-loop.ts`) and by the live rate that says how well it was kept
// (`run-board-timing-frames.ts`).

// joshuafolkken/kit#8825: no frame follows the last sooner than this — the board's frame ceiling, stated
// here alone: everything paced by it reads it, so a higher or lower ceiling is this one value. Eight
// milliseconds caps a board at 125 frames a second, and an effect moving between theme ticks at 120, a
// tick spaced evenly into six (`run-board-theme-layer.ts` → `moving_step`), as a 120 Hz display shows.
const MIN_FRAME_MS = 8
const MS_PER_SECOND = 1000
// The frames a second a board that is never late could draw.
const CEILING_FPS = Math.floor(MS_PER_SECOND / MIN_FRAME_MS)

// The whole frames a frame drawn `late_ms` past its due moment cost: none under one frame's time, so a
// timer's jitter costs nothing and a stall costs every frame it ran over.
function lost_frames(late_ms: number): number {
	return Math.max(0, Math.floor(late_ms / MIN_FRAME_MS))
}

const run_board_frame_pace = { CEILING_FPS, MIN_FRAME_MS, MS_PER_SECOND, lost_frames }

export { run_board_frame_pace }
