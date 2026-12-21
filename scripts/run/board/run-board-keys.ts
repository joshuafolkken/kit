import type { SectionKey } from './run-board-fit'
import type { ScrollHolder } from './run-board-fit-scroll'
import { run_board_fold } from './run-board-fold'
import type { BoardStore, FoldStore, ThemeStore } from './run-board-fold-store'
import { run_board_scroll } from './run-board-scroll'
import type { CueName } from './sound/run-board-sound-cues'
import { run_board_sound_prepare_book } from './sound/run-board-sound-prepare-book'
import type { TypingSound } from './sound/run-board-sound-typing'
import type { Theme } from './theme/run-board-theme-defs'

// The keys a live `run:board` reads: one per section, folding it or unfolding it (`run-board-fold.ts`),
// `s`, flipping the sound on and off (joshuafolkken/kit#7953), and ↑ ↓, scrolling a section
// (`run-board-scroll.ts`).
// The terminal is put in raw mode so a key arrives without Enter, which also stops it from turning
// Ctrl-C into SIGINT — so Ctrl-C is read as a key and quits, and leaving puts the terminal back.

const CTRL_C = '\u{3}'
const SWITCHED_ON_CUE: CueName = 'launch'

type Cue = (name: CueName) => void
type Trill = Pick<TypingSound, 'set'>

// The board's cue and the typing trill the sound switch gates; none plays without them. `claim` is
// asked first of every chunk the folds would take, and takes it where it answers true (a themed board's
// hidden demo key, `run-board-theme-keys.ts`). `redraw` asks the board to show a fold or the sound switch
// at once, not on the next second (joshuafolkken/kit#8939).
// `scroll` is where ↑ and ↓ scroll a section (`run-board-scroll.ts`); none reads them as nothing.
interface KeySounds {
	cue?: Cue | undefined
	trill?: Trill | undefined
	claim?: ((chunk: string) => boolean) | undefined
	redraw?: (() => void) | undefined
	scroll?: ScrollHolder | undefined
}

// The keyboard as the board uses it; `interrupt` is what Ctrl-C does once raw mode reads it as a key,
// and `store` where the folds and the sound switch are kept across launches — none keeps them until
// the board closes.
interface KeyInput {
	is_tty: boolean
	raw: (is_raw: boolean) => void
	listen: (on_data: (chunk: string) => void) => void
	close: () => void
	interrupt: () => void
	store?: (FoldStore & Partial<BoardStore> & Partial<ThemeStore>) | undefined
	controls?: Controls | undefined
}

// joshuafolkken/kit#9182: a board worked by more than its keys — a served page's buttons
// (`run-board-serve-controls.ts`). `sound` is handed the sound switch's flip and `theme` what shows a theme
// by its value, each to call where a key would be pressed, so a button and its key are one switch;
// `demo` is handed what enters demo mode and leaves it, as its key does; `shown` is told the theme shown,
// whether demo mode is on, the play key it last played (none until one is, and out of demo mode) and
// whether the effects move smoothly (`ThemeRun.is_smooth`), each time a key or a pick changes any. `quit` is handed what Ctrl-C does — on a themed board its
// ending first (`run-board-theme-keys.ts` → `ending_input`) — so a power button and Ctrl-C are one switch.
interface Controls {
	sound?: (flip: () => void) => void
	theme?: (show: (value: Theme | '') => void) => void
	demo?: (toggle: () => void) => void
	// Handed what steps the frame ceiling as demo mode's key does, the board redrawn at once — a served
	// page's menu entry, in demo mode or out of it (`run-board-theme-keys.ts` → `controlled`).
	ceiling?: (step: () => void) => void
	quit?: (interrupt: () => void) => void
	// joshuafolkken/kit#9182: handed a themed board's stop without leaving — a served page's, its server
	// stopped (`run-board-theme-keys.ts` → `stop_switch_of`).
	stop?: (stop: StopSwitch) => void
	shown?: (
		value: Theme | '',
		is_demo: boolean,
		effect: string | undefined,
		is_smooth?: boolean,
	) => void
}

// A board stopped where it is: `stop` plays its ending and holds its last frame, no key leaving it,
// and calls `ended` once that frame holds — false where there is no ending to play; `again` starts it
// anew from its opening.
interface StopSwitch {
	stop: (ended: () => void) => boolean
	again: () => void
}

// What `intercept` hands each chunk of keys to; a taker that needs no key reads none.
type KeyTaker = (chunk?: string) => void

// The sections folded so far, read at every redraw — none where no key can be read — and what puts the
// terminal back.
// `intercept` hands every chunk of keys, Ctrl-C aside, to `on_key` instead of the folds, until the
// returned release is called.
// `sound` is the switch `s` flips, and `cue` the board's cue played only while it is on.
interface KeyReading {
	folded: (() => ReadonlySet<SectionKey>) | undefined
	stop?: (() => void) | undefined
	intercept?: ((on_key: KeyTaker) => () => void) | undefined
	sound?: (() => boolean) | undefined
	cue?: Cue | undefined
}

// What a chunk of keys leaves folded, each key in the order typed.
function folded_by(folded: ReadonlySet<SectionKey>, chunk: string): ReadonlySet<SectionKey> {
	let next = folded

	for (const key of chunk) next = run_board_fold.toggled(next, key)

	return next
}

function same(left: ReadonlySet<SectionKey>, right: ReadonlySet<SectionKey>): boolean {
	return left.size === right.size && [...left].every((section) => right.has(section))
}

// A key saves only what it changed, and asks a redraw only then; a section it folds or unfolds is put
// back at the top of its scroll.
function folding(
	input: KeyInput,
	sounds: Pick<KeySounds, 'redraw' | 'scroll'>,
): {
	fold: (chunk: string) => void
	folded: () => ReadonlySet<SectionKey>
} {
	let folded: ReadonlySet<SectionKey> = input.store?.load() ?? new Set()

	return {
		fold: (chunk) => {
			const next = folded_by(folded, chunk)
			const is_changed = !same(next, folded)

			run_board_scroll.refolded(sounds.scroll, folded, next)
			folded = next
			if (!is_changed) return
			input.store?.save(next)
			sounds.redraw?.()
		},
		folded: () => folded,
	}
}

// The sound switch's new setting, saved where the keyboard keeps it.
function saved(input: KeyInput, is_on: boolean): boolean {
	input.store?.save_sound?.(is_on)

	return is_on
}

// The sound switched on: the preparer started where none runs, as a sound-on start starts it
// (`run-board-live-sound.ts` → `ready`), so the board's cues are made — in no theme as in one — and the
// launch cue played once, as the store holds it now: one not stored yet rings the bell.
function switched_on(cue: Cue | undefined): void {
	run_board_sound_prepare_book.ahead()
	cue?.(SWITCHED_ON_CUE)
}

// The sound switch, on as the store last left it, saved on every flip; switching it on plays the launch
// cue once, so a person hears at once that it works, and switching it off silences the trill sounding
// then (joshuafolkken/kit#8250).
function sounding(
	input: KeyInput,
	cue: Cue | undefined,
	trill: Trill | undefined,
	redraw: (() => void) | undefined,
): { flip: () => void; sound: () => boolean } {
	let is_on = input.store?.load_sound?.() ?? true

	return {
		flip: () => {
			is_on = saved(input, !is_on)
			if (is_on) switched_on(cue)
			else trill?.set(false)
			redraw?.()
		},
		sound: () => is_on,
	}
}

// Each key in the chunk: `s` flips the sound and redraws the header's switch, every other key goes to the
// folds.
function pressing(
	input: KeyInput,
	sounds: KeySounds,
): Omit<KeyReading, 'intercept' | 'stop'> & {
	press: (chunk: string) => void
} {
	const { cue, trill, redraw, scroll } = sounds
	const { fold, folded } = folding(input, sounds)
	const { flip, sound } = sounding(input, cue, trill, redraw)

	input.controls?.sound?.(flip)
	if (scroll !== undefined) scroll.redraw = redraw

	return {
		folded,
		sound,
		cue: (name) => {
			if (sound()) cue?.(name)
		},
		press: (chunk) => {
			const keys = run_board_scroll.scrolled(scroll, chunk)

			fold(keys)
			for (const key of keys) if (key === run_board_fold.SOUND_KEY) flip()
		},
	}
}

// A chunk the folds would take, unless `claim` takes it first.
function claimed(
	press: (chunk: string) => void,
	claim: ((chunk: string) => boolean) | undefined,
): (chunk: string) => void {
	return (chunk) => {
		if (claim?.(chunk) !== true) press(chunk)
	}
}

// The board's quit switch handed to its controls: the interrupt Ctrl-C calls, bound here once.
function bind_quit(input: KeyInput): void {
	input.controls?.quit?.(input.interrupt)
}

// Each chunk read: Ctrl-C quits, any other goes to the taker holding the keys, else to `take`.
function listener(
	input: KeyInput,
	take: (chunk: string) => void,
	held: { taker: KeyTaker | undefined },
): (chunk: string) => void {
	return (chunk) => {
		if (chunk.includes(CTRL_C)) input.interrupt()
		else if (held.taker === undefined) take(chunk)
		else held.taker(chunk)
	}
}

function read_keys(input: KeyInput | undefined, sounds: KeySounds = {}): KeyReading {
	if (input?.is_tty !== true) return { folded: undefined }

	const { press, ...reading } = pressing(input, sounds)
	const held: { taker: KeyTaker | undefined } = { taker: undefined }

	bind_quit(input)
	input.raw(true)
	input.listen(listener(input, claimed(press, sounds.claim), held))

	return {
		...reading,
		stop: () => {
			input.raw(false)
			input.close()
		},
		intercept: (on_key) => {
			held.taker = on_key

			// A reveal ending under the exit wipe leaves the wipe's taker in place.
			return () => {
				if (held.taker === on_key) held.taker = undefined
			}
		},
	}
}

const run_board_keys = { CTRL_C, read_keys }

export { run_board_keys }
export type { Controls, KeyInput, KeyReading, KeyTaker, StopSwitch }
