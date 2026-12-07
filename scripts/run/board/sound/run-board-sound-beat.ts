// A beat from inside a long render (joshuafolkken/kit#9399): a sound preparer's thread says it is alive
// at least once every `every_ms` while it synthesizes, so the board measures its silence by the beat
// rather than by the longest render (`run-board-sound-prepare-book.ts` → `SILENCE_MS`). The synthesis
// loops call `beat` between their pieces; it changes no sample. Off — on a board's own thread, in a
// browser — it is one check.

const pulse = { is_on: false, every_ms: 0, at_ms: 0, told: (): void => undefined }

// `told` called from inside a render at most once every `every_ms`.
function on_beat(told: () => void, every_ms: number): void {
	pulse.is_on = true
	pulse.every_ms = every_ms
	pulse.at_ms = performance.now()
	pulse.told = told
}

// One step of a render: tells the listener where a beat is due.
function beat(): void {
	if (!pulse.is_on) return
	const now_ms = performance.now()

	if (now_ms - pulse.at_ms < pulse.every_ms) return
	pulse.at_ms = now_ms
	pulse.told()
}

const run_board_sound_beat = { beat, on_beat }

export { run_board_sound_beat }
