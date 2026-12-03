import type { KeyReading } from './run-board-keys'
import { run_board_preparing } from './run-board-preparing'
import { run_board_sound_desk, type BoardPlayer } from './run-board-sound-desk'
import { run_board_sound_prepare } from './run-board-sound-prepare'
import { run_board_sound_prepare_wait } from './run-board-sound-prepare-wait'
import type { Score } from './run-board-sound-score'
import type { EventKind, TypingSound } from './run-board-sound-typing'
import { run_board_sound_wav } from './run-board-sound-wav'
import type { BoardPorts } from './run-board-state'
import { run_board_theme_defs, type Theme } from './run-board-theme-defs'
import type { PartName } from './run-board-theme-host-types'
import { run_board_theme_sound } from './run-board-theme-sound'

// The live board's one-shot sounds (joshuafolkken/kit#8917): a theme's typed end and its score's sound of
// each event and part, each played once and let go, so it sounds over the trill and any other sound
// still playing, under the sound switch. Each is played by the board's player — this machine's where it
// names none (joshuafolkken/kit#9182, `run-board-sound-desk.ts`).

const { THEME_DEFS } = run_board_theme_defs
const { desk_of } = run_board_sound_desk

// The theme the board shows this moment, none while it shows none.
type Shown = () => Theme | undefined

// An event's or a part's rank: NOTICE > ROW > PROGRESS, as their effects cut in
// (`run-board-theme-events.ts`), and a part over all.
const RANK: Readonly<Record<EventKind | PartName, number>> = {
	progress: 0,
	row: 1,
	notice: 2,
	opening: 3,
	ending: 3,
}
// The longest a board's first frame waits for the resident player's output to open: a Bluetooth output
// takes a second or more (`run-board-sound-resident.ts`), the player's own start on top.
const READY_WAIT_MS = 2000

// Every sound the board started ended: an effect gave way to another on screen.
function hush(player?: BoardPlayer): void {
	run_board_sound_desk.hush(desk_of(player))
}

type Trill = Pick<TypingSound, 'stop' | 'hush'>

// What ends a leaving board's sounds: its trill, every sound its player plays, and the player.
function ended(trill: Trill | undefined, player: BoardPlayer | undefined): Array<() => void> {
	const desk = desk_of(player)

	return [
		() => trill?.stop(),
		() => {
			if (trill !== undefined) desk.trills.delete(trill)
			run_board_sound_desk.hush(desk)
		},
		desk.player.close,
	]
}

// The board leaving: the trill stopped, every sound hushed, the resident player closed, then each of `steps`. Each runs though one
// before it threw, so a failing step never leaves a sound playing on (joshuafolkken/kit#9027); the
// first failure is rethrown once all have run.
function leave_with(
	trill: Trill | undefined,
	steps: Array<() => void>,
	player?: BoardPlayer,
): void {
	const failures: Array<unknown> = []

	for (const step of [...ended(trill, player), ...steps]) {
		try {
			step()
		} catch (error: unknown) {
			failures.push(error)
		}
	}

	if (failures.length > 0) throw failures[0]
}

// `trill` hushed with every other sound of its player from here on.
function heard(trill: Pick<TypingSound, 'hush'>, player?: BoardPlayer): void {
	desk_of(player).trills.add(trill)
}

// The theme's typed end played once (joshuafolkken/kit#8697); nothing in no theme or a theme with none.
function typed_end_of(theme: Theme | undefined, player?: BoardPlayer): () => void {
	return () => {
		const file = theme === undefined ? undefined : THEME_DEFS[theme].typed_end()

		run_board_sound_desk.played(desk_of(player), file)
	}
}

// Whether the sound switch is on; on where the keys carry none.
function is_sounding(keys: KeyReading): boolean {
	return keys.sound?.() ?? true
}

// `typed_end` sounded only while the sound switch is on.
function switched_end(keys: KeyReading, typed_end: (() => void) | undefined): () => void {
	return () => {
		if (is_sounding(keys)) typed_end?.()
	}
}

type Scored = Pick<
	TypingSound,
	'event' | 'part' | 'flush' | 'warm_event' | 'warm_part' | 'delay_ms'
>

// The shown theme's sound of an event or a part as it starts, under the sound switch; each rendered
// ahead by the warm ports as the frame that starts it is drawn, and the picture drawn behind the sound by
// the output's delay while the switch is on (joshuafolkken/kit#9087).
function scored(keys: KeyReading, shown: Shown, player?: BoardPlayer): Scored {
	const desk = desk_of(player)
	const { ranked, warmed } = run_board_sound_desk

	function score(): Score | undefined {
		const theme = shown()

		return theme === undefined || !is_sounding(keys) ? undefined : THEME_DEFS[theme].score
	}

	return {
		event: (kind, letters, text) => {
			ranked(desk, score()?.[kind](letters, text), RANK[kind])
		},
		part: (name, ms) => {
			ranked(desk, score()?.part(name, ms), RANK[name])
		},
		flush: () => {
			run_board_sound_desk.flush(desk)
		},
		warm_event: (kind, letters, text) => warmed(desk, score()?.[kind](letters, text)),
		warm_part: (name, ms) => warmed(desk, score()?.part(name, ms)),
		delay_ms: () => (is_sounding(keys) ? desk.player.delay_ms() : 0),
	}
}

// An opening a key skipped: every sound it was playing ends — its bed, the trill's loop, its typed end
// — and, under the sound switch, its last sound, the board appearing, plays once as the board shows.
// Let go rather than held, so the board's first events still sound over it. Part of the typing voice, so
// a board that heard no trill (`--sound off`, joshuafolkken/kit#8915) stays silent even after an `s` flip.
function skipped(
	keys: KeyReading | undefined,
	theme: Theme | undefined,
	player?: BoardPlayer,
): void {
	const desk = desk_of(player)

	run_board_sound_desk.hush(desk)
	if (theme === undefined || keys === undefined || desk.trills.size === 0) return
	if (is_sounding(keys)) run_board_sound_desk.played(desk, THEME_DEFS[theme].score.appear())
}

// The board a theme is warmed for: its player and its keys.
interface Warming {
	player?: BoardPlayer | undefined
	keys?: KeyReading | undefined
}

// `theme`'s own sounds resolved (`run-board-sound-prepare.ts` → `first_showing`) — its NOTICE, the
// board appearing, its typing at the theme's letter pace (the only pace its trill plays:
// `run-board-theme-sound.ts` → `voice_of`), its typed end and its primed samples; the ones a player is
// told of — none without keys whose switch is on.
function rendered(theme: Theme, keys: KeyReading | undefined): Array<string | undefined> {
	const files = run_board_sound_prepare.first_showing(theme)

	return keys !== undefined && is_sounding(keys) ? files : []
}

// `theme`'s own sounds (`rendered`) made ready as the board first shows it — the NOTICE is the longest
// track, which would hold the board's frames while it renders as the first NOTICE starts
// (joshuafolkken/kit#9087) — and the resident player opened. Where `keys` are given and their switch
// is on, the player is told of them, to make them ready. Every first showing primes, cached tracks or
// not: a ROW or PROGRESS length met later then renders only what depends on it. Whatever the store
// lacks is rendered here unless the theme was prepared ahead (`run-board-sound-prepare-thread.ts`);
// a probe (`run-board-sound-wav.ts` → `would_render`) notes it and opens no player.
function warm(theme: Theme | undefined, { player, keys }: Warming = {}): void {
	if (theme === undefined) return
	const desk = desk_of(player)

	for (const file of rendered(theme, keys)) run_board_sound_desk.warmed(desk, file)
	if (run_board_sound_wav.is_probing()) return
	desk.player.prepare()
}

// The theme a board voices, and the last one its own sounds were made ready for.
interface Voice {
	theme: Theme | undefined
	warmed: Theme | undefined
}

// The theme `shown` names, the trill put in its voice each time it changes (Issue 4-4: demo mode's
// switch), so the trill sounds the theme on screen, not the one launched.
function voicer(typing: TypingSound, shown: Shown, voice: Voice): Shown {
	return () => {
		const theme = shown()

		if (theme !== undefined && theme !== voice.theme) {
			typing.revoice?.(run_board_theme_sound.voice_of(theme))
			voice.theme = theme
		}

		return theme
	}
}

interface Readied {
	preparing: () => boolean
	warm_theme: () => void
	is_first_showing: () => boolean
	until_ready: () => Promise<void>
}

// The theme shown whose own sounds are still to be made ready, none once they are — or while the
// sound switch is off: a board that plays nothing renders nothing and shows no mark, and is made ready
// as the switch turns on.
function unready(shown: Shown, voice: Voice, keys: KeyReading | undefined): Theme | undefined {
	const theme = shown()

	return theme === voice.warmed || (keys !== undefined && !is_sounding(keys)) ? undefined : theme
}

// Whether making `theme` ready would render a sound (`warm`, run as a probe); where a preparer renders
// for the board (`run-board-sound-prepare-wait.ts`), one that would is asked of it.
function is_missing(theme: Theme, board: Warming): boolean {
	const is_lacking = run_board_sound_wav.would_render(() => {
		warm(theme, board)
	})

	if (is_lacking && run_board_sound_prepare_wait.can_prepare()) {
		run_board_sound_prepare_wait.request(theme)
	}

	return is_lacking
}

// `theme` made ready on the board's thread, unless the preparer renders what it lacks: the board then
// goes on under the mark, and makes it ready on a frame after the preparer is done.
function warm_unless_prepared(theme: Theme | undefined, voice: Voice, board: Warming): void {
	const is_probing = run_board_sound_wav.is_probing()

	if (theme === undefined || is_probing) {
		warm(theme, board)

		return
	}

	if (run_board_sound_prepare_wait.can_prepare() && is_missing(theme, board)) return
	// Ready from here on, so nothing of it is held back as it is made ready (`is_withheld`).
	voice.warmed = theme
	warm(theme, board)
}

// Whether the board's thread holds back the shown theme's sounds: a preparer renders what it lacks,
// and the board has not made it ready yet. Its events and parts then sound nothing rather than render
// (`run-board-sound-wav.ts` → `withhold`).
function is_withheld(shown: Shown, voice: Voice, keys: KeyReading | undefined): boolean {
	return run_board_sound_prepare_wait.can_prepare() && unready(shown, voice, keys) !== undefined
}

// The shown theme's own sounds made ready once per showing, and whether doing so would render — the
// board then shows the preparing mark first (`run-board-spin.ts`); the start waits, bounded, for a
// preparer rendering them (`ready`).
function readied(shown: Shown, voice: Voice, board: Warming): Readied {
	run_board_sound_wav.withhold(() => is_withheld(shown, voice, board.keys))

	return {
		preparing: () => {
			const theme = unready(shown, voice, board.keys)

			return theme !== undefined && is_missing(theme, board)
		},
		warm_theme: () => {
			const theme = unready(shown, voice, board.keys)

			if (theme !== undefined) warm_unless_prepared(theme, voice, board)
		},
		is_first_showing: () => shown() !== voice.warmed,
		until_ready: async () => {
			const theme = unready(shown, voice, board.keys)

			if (theme !== undefined) await run_board_sound_prepare_wait.until(theme)
		},
	}
}

// The trill reaches the draws only of a board a theme run draws, sounds only while a theme is shown and
// the sound switch is on (joshuafolkken/kit#8250), and in the shown theme's voice; `stop` stays the
// board's, called as it leaves. `typed_end` sounds, under the same switch, as the opening's line types
// through (joshuafolkken/kit#8697); an event's and a part's own sounds, the typed end of a ROW or a
// PROGRESS among them, sound from the shown theme's score (joshuafolkken/kit#8917).
function trill_of(
	ports: Pick<BoardPorts, 'typing_sound' | 'player'>,
	keys: KeyReading,
	shown: Shown | undefined,
	typed_end?: () => void,
): TypingSound | undefined {
	const { typing_sound: typing, player } = ports

	if (typing === undefined || shown === undefined) return undefined

	const voice: Voice = { theme: shown(), warmed: undefined }
	const voiced = voicer(typing, shown, voice)
	const ready_parts = readied(shown, voice, { player, keys })

	heard(typing, player)
	// A start whose sounds still render is made ready by `ready`, once the mark is on screen.
	if (!ready_parts.preparing()) ready_parts.warm_theme()

	return {
		set: (is_on, left_ms) => {
			const is_shown = voiced() !== undefined

			typing.set(is_on && is_shown && is_sounding(keys), left_ms)
		},
		stop: typing.stop,
		typed: switched_end(keys, typed_end),
		mark: run_board_preparing.mark_of(),
		...ready_parts,
		...scored(keys, shown, player),
	}
}

type ReadyBoard = Pick<
	BoardPorts,
	'sleep' | 'typing_sound' | 'player' | 'write' | 'write_drawn' | 'size' | 'color_depth'
>

// The preparing mark written on the entered screen and given time to show: two sleeps, as a browser's
// sleep resumes on a display frame before that frame is painted.
async function marked(board: ReadyBoard): Promise<void> {
	run_board_preparing.write_box(board)
	await board.sleep(0)
	await board.sleep(0)
}

function is_preparing(trill: TypingSound | undefined): trill is TypingSound {
	return trill?.preparing?.() === true
}

// A start whose theme's sounds still render: the mark shown, then the theme's own sounds made ready —
// the first frames make its parts' and events' sounds ready while the mark is still on screen, and
// draw over it. Where a preparer renders them, the start waits for it no longer than `READY_WAIT_MS`,
// its thread free; past that the board goes on under the mark and makes them ready once the preparer
// is done. A start whose files are cached was made ready as its trill was made, and sleeps for none of
// this.
async function prepared(board: ReadyBoard): Promise<void> {
	const trill = board.typing_sound

	if (!is_preparing(trill)) return
	await marked(board)

	if (trill.until_ready !== undefined) {
		await Promise.race([trill.until_ready(), board.sleep(READY_WAIT_MS)])
	}

	trill.warm_theme?.()
	run_board_preparing.shown(trill.mark)
}

// The wait a board's first frame owes the resident player, none where no sound of the opening would be
// lost: no trill, no theme shown, the sound switch off, or no player still opening.
function awaited(
	board: Pick<BoardPorts, 'typing_sound' | 'player'>,
	keys: KeyReading,
	shown: Shown | undefined,
): Promise<void> | undefined {
	if (board.typing_sound === undefined || shown?.() === undefined) return undefined

	return is_sounding(keys) ? desk_of(board.player).player.opening() : undefined
}

// The board's first frame held until the resident player's output is open, so the opening's first
// sounds are heard from their start: a `play` and its `stop` sent before then wait in the player's stdin
// and are read together, the sound never heard. No longer than `READY_WAIT_MS`, so a slow or stuck
// player never keeps the board; the clock is asked for no sleep where there is nothing to wait for.
// A theme whose sounds still render is warmed first, under the preparing mark (`prepared`).
async function ready(board: ReadyBoard, keys: KeyReading, shown: Shown | undefined): Promise<void> {
	await prepared(board)
	const opening = awaited(board, keys, shown)

	if (opening !== undefined) await Promise.race([opening, board.sleep(READY_WAIT_MS)])
}

const run_board_live_sound = {
	READY_WAIT_MS,
	heard,
	hush,
	is_sounding,
	leave_with,
	ready,
	scored,
	skipped,
	switched_end,
	trill_of,
	typed_end_of,
	warm,
}

export { run_board_live_sound }
export type { Shown }
