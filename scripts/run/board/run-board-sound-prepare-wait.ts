// The board's side of its sound preparer (`run-board-sound-prepare-thread.ts`), with nothing of Node's,
// so a browser's board reads it too and finds no preparer. Each theme has a status the preparer's
// thread sets in memory shared with the board: pending until its first-showing sounds are in the
// store, then done or failed. Where a preparer runs or can be started (`offer`), a first showing whose
// sounds are missing never renders them on the board's thread: it asks the preparer for the theme —
// moved to the front of its queue, joined where it is in flight already, the preparer started where
// none runs — and the board goes on under the preparing mark; the start alone waits for it, bounded
// (`run-board-live-sound.ts` → `ready`). With none (a browser, a served board's server, a test), the
// board renders as it always did.

const PENDING = 0
const DONE = 1
const FAILED = 2
// How often a start waiting for its theme looks at its status.
const POLL_MS = 20

// A running preparer: the themes in the order their statuses are kept, the statuses, and how a theme
// is asked for.
interface Preparer {
	themes: ReadonlyArray<string>
	status: Int32Array
	ask: (theme: string) => void
}

const state: { preparer: Preparer | undefined; start: (() => void) | undefined } = {
	preparer: undefined,
	start: undefined,
}

function attach(preparer: Preparer): void {
	state.preparer = preparer
}

// The preparer gone: every first showing waiting on it woken, to find it gone.
function detach(): void {
	const { preparer } = state

	state.preparer = undefined
	if (preparer === undefined) return
	for (const index of preparer.themes.keys()) Atomics.notify(preparer.status, index)
}

// How this board starts a preparer when a first showing asks for one and none runs.
function offer(start: () => void): void {
	state.start = start
}

// Whether a first showing's missing sounds are the preparer's to render, not the board's thread's.
function can_prepare(): boolean {
	return state.preparer !== undefined || state.start !== undefined
}

// Where `theme`'s status is kept, and how it is asked for; none where no preparer has it.
interface Slot {
	status: Int32Array
	index: number
	ask: (theme: string) => void
}

function slot_of(theme: string): Slot | undefined {
	const { preparer } = state
	const index = preparer?.themes.indexOf(theme) ?? -1

	return preparer === undefined || index === -1 ? undefined : { ...preparer, index }
}

// The preparer started where one can be and none runs.
function ensure(): void {
	if (state.preparer === undefined) state.start?.()
}

// `theme` asked for, the preparer started where none runs, its status pending again: a theme the
// store lacks is not done, whatever an earlier production left.
function request(theme: string): void {
	ensure()
	const slot = slot_of(theme)

	if (slot === undefined) return
	Atomics.store(slot.status, slot.index, PENDING)
	slot.ask(theme)
}

// Settles once `theme` is no longer pending, or no preparer has it, looking every `POLL_MS`; never
// holds the board's thread.
async function until(theme: string): Promise<void> {
	const slot = slot_of(theme)

	if (slot === undefined || Atomics.load(slot.status, slot.index) !== PENDING) return
	await new Promise((resolve) => {
		setTimeout(resolve, POLL_MS)
	})
	await until(theme)
}

const run_board_sound_prepare_wait = {
	DONE,
	FAILED,
	PENDING,
	attach,
	can_prepare,
	detach,
	ensure,
	offer,
	request,
	until,
}

export { run_board_sound_prepare_wait, type Preparer }
