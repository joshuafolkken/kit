import type { KeyReading } from './run-board-keys'
import { run_board_preparing } from './run-board-preparing'
import type { BoardPorts } from './run-board-state'
import { run_board_sound_codec_variant } from './sound/run-board-sound-codec-variant'
import { run_board_sound_desk, type BoardPlayer, type Desk } from './sound/run-board-sound-desk'
import { run_board_sound_prepare_ask } from './sound/run-board-sound-prepare-ask'
import { run_board_sound_prepare_book } from './sound/run-board-sound-prepare-book'
import type { Score } from './sound/run-board-sound-score'
import {
	run_board_sound_showing,
	type Readied,
	type Shown,
	type Voice,
} from './sound/run-board-sound-showing'
import type { EventKind, TypingSound } from './sound/run-board-sound-typing'
import { run_board_sound_wait } from './sound/run-board-sound-wait'
import type { PartName } from './theme/host/run-board-theme-host-types'
import { run_board_theme_defs, type Theme } from './theme/run-board-theme-defs'
import { run_board_theme_opening_ms } from './theme/run-board-theme-opening-ms'
import { run_board_theme_sound } from './theme/run-board-theme-sound'

// The live board's one-shot sounds (joshuafolkken/kit#8917): a theme's typed end and its score's sound of
// each event and part, each played once and let go, so it sounds over the trill and any other sound
// still playing, under the sound switch. Each is played by the board's player — this machine's where it
// names none (joshuafolkken/kit#9182, `run-board-sound-desk.ts`).

const { THEME_DEFS } = run_board_theme_defs
const { desk_of } = run_board_sound_desk
const { is_sounding, readied, warm } = run_board_sound_showing
const { start_parts } = run_board_theme_opening_ms
const { event_sound, waits_of } = run_board_sound_wait
const { VARIANT_THEME } = run_board_sound_codec_variant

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
// The latest `named` ask of each desk: a sound made after a later ask came is never played.
const LATEST_ASKS = new WeakMap<Desk, object>()

// Every sound the board started ended, and any `named` one still being made never played (latest
// wins): an effect gave way to another on screen.
function hush(player?: BoardPlayer): void {
	const desk = desk_of(player)

	LATEST_ASKS.delete(desk)
	run_board_sound_desk.hush(desk)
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
		// The preparer kept while the board ran (`run-board-sound-prepare-book.ts`).
		run_board_sound_prepare_book.close,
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

// How a part's sound is resolved: as every sound is, or through the showing, which asks a preparer for
// a missing one (`run-board-sound-showing.ts` → `part`).
type PartGate = Readied['part']

// A sound's handle, none for a silent one or one skipped.
type File = string | undefined

function as_is<T>(_name: unknown, _ms: number, resolve: () => T): T {
	return resolve()
}

// The shown theme's score while the sound switch is on.
function score_of(keys: KeyReading, shown: Shown): Score | undefined {
	const theme = shown()

	return theme === undefined || !is_sounding(keys) ? undefined : THEME_DEFS[theme].score
}

// The shown theme's sound files, read and never rendered here (`run-board-sound-wait.ts`): an event's,
// and a part's through `gate`.
function scoring(
	keys: KeyReading,
	shown: Shown,
	gate: PartGate,
): {
	event_file: (kind: EventKind, letters: number, text?: string) => File
	part_file: (name: PartName, ms: number) => File
} {
	return {
		event_file: (kind, letters, text) =>
			event_sound(() => score_of(keys, shown)?.[kind](letters, text)),
		part_file: (name, ms) => gate(name, ms, () => score_of(keys, shown)?.part(name, ms)),
	}
}

// The shown theme's sound of an event or a part as it starts, under the sound switch; each rendered
// ahead by the warm ports as the frame that starts it is drawn, and the picture drawn behind the sound by
// the output's delay while the switch is on (joshuafolkken/kit#9087).
function scored(
	keys: KeyReading,
	shown: Shown,
	player?: BoardPlayer,
	gate: PartGate = as_is,
): Scored {
	const desk = desk_of(player)
	const { ranked, warmed } = run_board_sound_desk
	const { event_file, part_file } = scoring(keys, shown, gate)

	return {
		event: (kind, letters, text) => {
			ranked(desk, event_file(kind, letters, text), RANK[kind])
		},
		part: (name, ms) => {
			ranked(desk, part_file(name, ms), RANK[name])
		},
		flush: () => {
			run_board_sound_desk.flush(desk)
		},
		warm_event: (kind, letters, text) => warmed(desk, event_file(kind, letters, text)),
		warm_part: (name, ms) => warmed(desk, part_file(name, ms)),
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

// The theme `shown` names, the trill put in its voice each time it changes (Issue 4-4: demo mode's
// switch), so the trill sounds the theme on screen, not the one launched.
function voicer(typing: TypingSound, shown: Shown, voice: Voice): Shown {
	return () => {
		const theme = shown()

		if (theme !== undefined && theme !== voice.theme) {
			typing.revoice?.(run_board_theme_sound.voice_of(theme, voice.letter_ms))
			voice.theme = theme
		}

		return theme
	}
}

// The trill put in the voice of the theme it sounds at each new pace (F53): it clicks at the pace of
// the place typing, as the picture types it.
function pacer(typing: TypingSound, voice: Voice): TypingSound['pace'] {
	return (letter_ms) => {
		if (letter_ms === voice.letter_ms) return
		voice.letter_ms = letter_ms

		if (voice.theme !== undefined) {
			typing.revoice?.(run_board_theme_sound.voice_of(voice.theme, letter_ms))
		}
	}
}

// The trill turned on only while a theme is shown and the sound switch is on.
function set_of(typing: TypingSound, voiced: Shown, keys: KeyReading): TypingSound['set'] {
	return (is_on, left_ms) => {
		const is_shown = voiced() !== undefined

		typing.set(is_on && is_shown && is_sounding(keys), left_ms)
	}
}

// The trill reaches the draws only of a board a theme run draws, sounds only while a theme is shown and
// the sound switch is on (joshuafolkken/kit#8250), and in the shown theme's voice; `stop` stays the
// board's, called as it leaves. `typed_end` sounds, under the same switch, as the opening's line types
// through (joshuafolkken/kit#8697); an event's and a part's own sounds, the typed end of a ROW or a
// PROGRESS among them, sound from the shown theme's score (joshuafolkken/kit#8917).
function trill_of(
	ports: Pick<BoardPorts, 'typing_sound' | 'player' | 'size'>,
	keys: KeyReading,
	shown: Shown | undefined,
	typed_end?: () => void,
): TypingSound | undefined {
	const { typing_sound: typing, player } = ports

	if (typing === undefined || shown === undefined) return undefined

	const voice: Voice = { theme: shown(), warmed: undefined }
	const voiced = voicer(typing, shown, voice)
	const { part, start, voiced: theme, ...ready_parts } = readied(shown, voice, { player, keys })

	heard(typing, player)
	// The start asks the preparer for its theme, the opening on this screen with it and the ending
	// ahead, and `ready` waits for it; a start that asks nothing is made ready here.
	if (!start((shown_theme) => start_parts(shown_theme, ports.size?.()))) ready_parts.warm_theme()

	return {
		set: set_of(typing, voiced, keys),
		pace: pacer(typing, voice),
		stop: typing.stop,
		typed: switched_end(keys, typed_end),
		mark: run_board_preparing.mark_of(),
		...ready_parts,
		...scored(keys, shown, player, part),
		...waits_of({ theme, failed: ready_parts.noted }),
	}
}

type ReadyBoard = Pick<BoardPorts, 'sleep' | 'typing_sound' | 'player'>

// A start whose theme's sounds the preparer makes (`run-board-sound-showing.ts`): the loading box
// stays, the board's thread free, until the preparer answers for the theme and its opening — ready or
// failed, at once where none could start. It is never left waiting: a preparer silent for
// `SILENCE_MS` fails (`run-board-sound-prepare-book.ts`), and the first frame tells of a failure.
function is_preparing(trill: TypingSound | undefined): trill is TypingSound {
	return trill?.preparing?.() === true
}

async function prepared(board: ReadyBoard): Promise<void> {
	const trill = board.typing_sound

	if (!is_preparing(trill)) return
	await trill.until_ready?.()
	trill.warm_theme?.()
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
// A theme whose sounds the preparer makes is waited for first, under the loading box (`prepared`). A sound-on
// board starts its preparer, so a board in no theme has its cues made (`run-board-sound-cue-file.ts`).
async function ready(board: ReadyBoard, keys: KeyReading, shown: Shown | undefined): Promise<void> {
	if (is_sounding(keys)) run_board_sound_prepare_book.ahead()
	await prepared(board)
	const opening = awaited(board, keys, shown)

	if (opening !== undefined) await Promise.race([opening, board.sleep(READY_WAIT_MS)])
}

// The sound `name` made by the preparer, `waited` told as the wait starts and as it ends.
async function made(name: string, waited?: (is_waiting: boolean) => void): Promise<void> {
	waited?.(true)
	await run_board_sound_prepare_book.ask(run_board_sound_prepare_ask.named_ask(VARIANT_THEME, name))
	waited?.(false)
}

// A new ask made the latest on `desk`; whether it is still the latest, asked once its sound is made.
function latest_of(desk: Desk): () => boolean {
	const ask = {}

	LATEST_ASKS.set(desk, ask)

	return () => LATEST_ASKS.get(desk) === ask
}

// The codec palette's sound `name` alone in the sound variant in force (the sound demo's,
// `run-board-theme-sound-demo.ts`), under the sound switch, every sound before it ended: as the store
// holds it, else once the preparer has made it, `waited` told of the wait, and only while no later ask
// came (latest wins: a sound picked past while it was made never plays); silent where it could not.
async function named(
	keys: KeyReading | undefined,
	name: string,
	player?: BoardPlayer,
	waited?: (is_waiting: boolean) => void,
): Promise<void> {
	const desk = desk_of(player)
	const is_latest = latest_of(desk)
	const slot = run_board_sound_codec_variant.variant()
	const { score } = THEME_DEFS.codec

	function resolve(): string | undefined {
		return run_board_sound_codec_variant.within(slot, () => score.sound(name))
	}

	run_board_sound_desk.hush(desk)
	if (!is_sounding(keys)) return

	if (event_sound(resolve) === undefined) await made(name, waited)

	if (is_latest()) run_board_sound_desk.played(desk, event_sound(resolve))
}

const run_board_live_sound = {
	READY_WAIT_MS,
	heard,
	hush,
	is_sounding,
	leave_with,
	named,
	ready,
	scored,
	skipped,
	switched_end,
	trill_of,
	typed_end_of,
	warm,
}

export { run_board_live_sound }

export { type Shown } from './sound/run-board-sound-showing'
