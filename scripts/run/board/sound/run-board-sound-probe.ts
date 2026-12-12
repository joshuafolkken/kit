// Whether the sound cache (`run-board-sound-wav.ts`) renders now, apart from the cache itself: a probe
// running, a live board's thread holding its renders back, or a `held` call. The frame loop asks it
// (`run-board-spin.ts` → `would_prepare`) without the cache's store, so a module that draws frames
// alone — the theme add-on testing entry — carries no store.

// A probe running (`would_render`) and whether it met a sound still to render.
const probe = { is_active: false, is_missing: false }
// Whether this thread holds back its renders now — a live board's always does: only its preparer
// synthesizes (`run-board-sound-showing.ts` → `readied`), so a sound the store lacks sounds nothing
// here — how many `held` calls run, and how many sounds it held back.
const holding = { is_on: (): boolean => false, depth: 0, misses: 0 }

// Whether a render is held back: by a probe, by a live board's thread, or within `held`. A caller that
// keeps what it resolved keeps nothing resolved then, so it resolves again later.
function is_holding(): boolean {
	return probe.is_active || holding.depth > 0 || holding.is_on()
}

function withhold(is_on: () => boolean): void {
	holding.is_on = is_on
}

// What `resolve` gives with every render held back, and whether it met a sound it would have rendered.
function held<T>(resolve: () => T): { value: T; is_missing: boolean } {
	const { misses } = holding

	holding.depth += 1

	try {
		const value = resolve()

		return { value, is_missing: holding.misses > misses }
	} finally {
		holding.depth -= 1
	}
}

// A sound held back that was still to render: noted, and nothing rendered.
function note_missing(): void {
	probe.is_missing = true
	holding.misses += 1
}

// A probe meeting an entry not at hand: noted missing, so the board shows its preparing mark first.
function note_absent(): void {
	if (probe.is_active) probe.is_missing = true
}

// Whether `resolve` would render a sound: run with every missing one only noted — none rendered, none
// written — so the board can show its preparing mark before the real call renders them
// (`run-board-preparing.ts`). A sound the store holds is resolved as usual.
function would_render(resolve: () => unknown): boolean {
	probe.is_active = true
	probe.is_missing = false

	try {
		resolve()
	} finally {
		probe.is_active = false
	}

	return probe.is_missing
}

// Whether a probe runs: a caller that keeps what it resolved keeps nothing a probe left out.
function is_probing(): boolean {
	return probe.is_active
}

const run_board_sound_probe = {
	held,
	is_holding,
	is_probing,
	note_absent,
	note_missing,
	withhold,
	would_render,
}

export { run_board_sound_probe }
