import type { KeyReading } from '#scripts/run/board/run-board-keys'
import type { Failure } from '#scripts/run/board/run-board-preparing'
import type { Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import type { ShowingParts } from '#scripts/run/board/theme/run-board-theme-opening-ms'
import { run_board_sound_desk, type BoardPlayer } from './run-board-sound-desk'
import { run_board_sound_prepare } from './run-board-sound-prepare'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import {
	run_board_sound_prepare_book,
	type Outcome,
	type PartAsk,
} from './run-board-sound-prepare-book'
import { run_board_sound_wait, type PartAsks } from './run-board-sound-wait'
import { run_board_sound_wav } from './run-board-sound-wav'

// A theme's showing made ready (`run-board-live-sound.ts` → `trill_of`): its own sounds resolved once
// per showing, and whether any is missing — the board then shows the preparing mark first
// (`run-board-spin.ts`). On a live board only its preparer synthesizes (`run-board-sound-prepare-thread.ts`,
// a browser's `run-board-web-sound-prepare.ts`); the board's thread renders nothing at all
// (`readied`): the start asks the preparer for its theme whatever the store holds, and waits for the
// answer (`launched`); a later showing whose sounds the store holds is made ready at once; one that
// lacks any asks the preparer and waits, under the mark and with the theme's sounds skipped, never
// played late; once the preparer is done, the showing reads them and sounds from then on. A failed
// production — or no preparer that could start — leaves the showing silent, its failure told in the
// mark's box for a while (`run-board-preparing.ts` → `FAILED`); the next showing asks again. The start
// asks for its opening with its theme; it and every later showing begun ask for the theme's ending
// ahead, which nothing waits for. A showing the preparer made ready asks it for a part whose track is
// missing too (its length is the screen's), and skips that part meanwhile. With the sound switch off
// nothing is made ready and no mark or failure shows; switching it on is a showing like any other.

const { desk_of } = run_board_sound_desk
const { held_part, part_asks_of, retried } = run_board_sound_wait
const NO_PARTS: ShowingParts = { waited: [], ahead: [] }

// The theme the board shows this moment, none while it shows none.
type Shown = () => Theme | undefined

// The board a theme is warmed for: its player and its keys.
interface Warming {
	player?: BoardPlayer | undefined
	keys?: KeyReading | undefined
}

// The theme a board voices, the last showing its own sounds were made ready for (`showing_key`), and
// the pace its trill clicks at — none for the theme's own line's (`TypingSound.pace`).
interface Voice {
	theme: Theme | undefined
	warmed: string | undefined
	letter_ms?: number | undefined
}

// Where a showing the preparer makes ready stands: asked of it, made ready by it, or failed.
type Stage = 'asked' | 'ready' | 'failed'

// The parts a showing of a theme asks of the preparer with it (`run-board-theme-opening-ms.ts`).
type StartParts = (theme: Theme) => ShowingParts

// The showing the preparer was asked for: its key (`showing_key`), its stage and the wait for its
// answer; the failure the board tells of where its production failed.
interface Showing {
	key: string | undefined
	stage: Stage | undefined
	answered: Promise<void>
	failure: Failure | undefined
}

interface Readied {
	voiced: Shown
	preparing: () => boolean
	start: (parts: StartParts) => boolean
	failure: () => Failure | undefined
	// A failed ask of an event's or a part's sound told (`noted`).
	noted: () => void
	warm_theme: () => void
	is_first_showing: () => boolean
	is_waiting: () => boolean
	until_ready: () => Promise<void>
	part: <T>(name: PartAsk[0], ms: number, resolve: () => T) => T | undefined
}

// Whether the sound switch is on; on where the keys carry none.
function is_sounding(keys: KeyReading | undefined): boolean {
	return keys?.sound?.() ?? true
}

// The files a player is told of: none without keys whose switch is on.
function told(
	files: Array<string | undefined>,
	keys: KeyReading | undefined,
): Array<string | undefined> {
	return keys !== undefined && is_sounding(keys) ? files : []
}

// `theme`'s own sounds (`run-board-sound-prepare.ts` → `first_showing`) made ready as the board
// first shows it — the NOTICE is the longest track, which would hold the board's frames while it
// renders as the first NOTICE starts (joshuafolkken/kit#9087) — and the resident player opened. Where
// `keys` are given and their switch is on, the player is told of them, to make them ready. Every first
// showing primes, cached tracks or not: a ROW or PROGRESS length met later then renders only what
// depends on it. A probe (`run-board-sound-wav.ts` → `would_render`) notes what is missing and opens no
// player.
function warm(theme: Theme | undefined, { player, keys }: Warming = {}): void {
	if (theme === undefined) return
	const desk = desk_of(player)
	const files = run_board_sound_prepare.first_showing(theme)

	for (const file of told(files, keys)) run_board_sound_desk.warmed(desk, file)
	if (run_board_sound_wav.is_probing()) return
	desk.player.prepare()
}

// The showing `theme` is in: its first-showing ask's id, which names the sound variant in force
// (`run-board-sound-prepare-ask.ts` → `theme_ask`) — a slot picked in the codec's sound demo is a
// showing of its own, so its own sounds are made ready for it, under the mark, as a theme switched to
// is; none with no theme.
function showing_key(theme: Theme | undefined): string | undefined {
	return theme === undefined ? undefined : run_board_sound_prepare_ask.theme_ask(theme).id
}

function showing_of(): Showing {
	return {
		key: undefined,
		stage: undefined,
		answered: Promise.resolve(),
		failure: undefined,
	}
}

// The showing forgotten, and its failure with it: the theme's next showing asks afresh.
function forgot(showing: Showing): void {
	showing.key = undefined
	showing.failure = undefined
}

// The theme shown whose own sounds are still to be made ready, none once they are — or while the
// sound switch is off: a board that plays nothing renders nothing and shows no mark; its showing is
// forgotten, so switching the sound on asks afresh.
function unready(shown: Shown, voice: Voice, board: Warming, showing: Showing): Theme | undefined {
	const theme = shown()

	if (!is_sounding(board.keys)) forgot(showing)

	return showing_key(theme) === voice.warmed || !is_sounding(board.keys) ? undefined : theme
}

function is_missing(theme: Theme, board: Warming): boolean {
	return run_board_sound_wav.would_render(() => {
		warm(theme, board)
	})
}

// The failure a failed production leaves for the board to tell of — a preparer that failed, or none
// that could start; none for one ready.
function failure_of(outcome: Outcome): Failure | undefined {
	return outcome === 'failed' ? { from_ms: undefined } : undefined
}

// The preparer's answers for `theme` and each of `parts`, each its own ask, taken by the showing where
// it still shows it and waits: the theme's outcome is the showing's; a part that failed is skipped, and
// asked again where the board needs it (`part_of`).
async function answer(
	showing: Showing,
	theme: Theme,
	parts: ReadonlyArray<PartAsk>,
): Promise<void> {
	const asked_theme = run_board_sound_prepare_book.ask(theme)
	const asks = parts.map(
		async (part) =>
			await run_board_sound_prepare_book.ask(run_board_sound_prepare_ask.part_ask(theme, part)),
	)
	const { key } = showing
	const [outcome] = await Promise.all([asked_theme, ...asks])

	if (showing.key !== key || showing.stage !== 'asked') return
	showing.stage = outcome
	showing.failure = failure_of(outcome)
}

// The preparer asked for `theme`, with the `parts` the start waits for with it: the showing waits for
// its answer.
function asked(showing: Showing, theme: Theme, parts: ReadonlyArray<PartAsk> = []): void {
	showing.key = showing_key(theme)
	showing.stage = 'asked'
	showing.failure = undefined
	showing.answered = answer(showing, theme, parts)
}

// `theme`'s parts asked of the preparer ahead of their playing — its ending — each its own ask that
// nothing waits for, so no mark and no failure is told of it: the exit's wait joins it
// (`run-board-sound-wait.ts` → `part_wait`).
function asked_ahead(theme: Theme, parts: ShowingParts = NO_PARTS): void {
	const { part_ask, typing_ask } = run_board_sound_prepare_ask
	const parts_ahead = parts.ahead.map((part) => part_ask(theme, part))
	// F53: the typing loop at each letter pace the theme's module sets, so it plays as its events type.
	const typings = (parts.paces ?? []).map((letter_ms) => typing_ask(theme, letter_ms))

	for (const ask of [...parts_ahead, ...typings]) void run_board_sound_prepare_book.ask(ask)
}

// `theme` made ready with every render held back, then ready from here on: what the store holds is
// read, and anything gone from it since is skipped rather than rendered here.
// Whether it met a sound it held back.
function warm_held(theme: Theme, voice: Voice, board: Warming): boolean {
	const { is_missing: is_lacking } = run_board_sound_wav.held(() => {
		warm(theme, board)
	})

	voice.warmed = showing_key(theme)

	return is_lacking
}

// A new showing the probe found stored made ready from the store. The probe trusts a sound this
// process resolved before (`run-board-sound-wav.ts` → `is_reusable`); one gone since — another board's
// size cap deletes what no board used for a day (`run-board-sound-prune.ts`) — is missed here, and the
// showing is asked of the preparer instead, as a showing the store lacks. A full store misses nothing.
// A failed showing of another theme is forgotten, so that theme shown again asks again.
function stored(theme: Theme, voice: Voice, board: Warming, showing: Showing): void {
	const was = voice.warmed

	if (showing.stage === 'failed') forgot(showing)
	if (!warm_held(theme, voice, board)) return
	voice.warmed = was
	asked(showing, theme)
}

// The shown theme's showing advanced where a preparer renders for the board: a new showing made ready
// where the store holds its sounds, else asked of the preparer; an asked one made ready once it is —
// anything still missing then is skipped, never asked again in that showing.
function advanced(theme: Theme, voice: Voice, board: Warming, showing: Showing): void {
	const is_new = showing.key !== showing_key(theme)

	if (is_new && is_missing(theme, board)) asked(showing, theme)
	else if (is_new) stored(theme, voice, board, showing)
	else if (showing.stage === 'ready') warm_held(theme, voice, board)
}

// The shown theme made ready by the preparer, never on this thread. A probe (the mark's question,
// `run-board-spin.ts`) only notes what is missing: it asks nothing and makes nothing ready.
function settled(theme: Theme, voice: Voice, board: Warming, showing: Showing): void {
	if (run_board_sound_wav.is_probing()) warm(theme, board)
	else advanced(theme, voice, board, showing)
}

// The theme whose events and parts wait on the preparer for a sound the store lacks
// (`run-board-sound-wait.ts`): the shown one once its showing is made ready, the sound switch on; none
// while its own sounds are not, when they sound nothing and wait for nothing.
function voiced(shown: Shown, voice: Voice, board: Warming, showing: Showing): Theme | undefined {
	const is_ready = unready(shown, voice, board, showing) === undefined

	return is_ready && is_sounding(board.keys) ? shown() : undefined
}

// A showing begun — the shown theme, or its slot, another than when last looked at, or the sound
// switched back on:
// the preparer started where none runs, as the start starts it (`launched`), its ending asked ahead,
// and its parts whose ask failed are asked again as they are next needed
// (`run-board-sound-wait.ts` → `retried`), as its own sounds are. A probe begins none: it starts and
// asks nothing, and leaves the showing to the frame's own warm.
function begun(context: Context): void {
	// The sound switched on is a showing like any other: none is shown while it is off.
	const theme = is_sounding(context.board.keys) ? context.shown() : undefined
	const key = showing_key(theme)

	if (key === context.seen || run_board_sound_wav.is_probing()) return
	context.seen = key
	if (theme === undefined) return
	run_board_sound_prepare_book.ahead()
	retried(context.asked_parts, theme)
	context.ahead = theme
}

// A part's sound — the launch's opening and a demo key's alike — read from the store, and asked of the
// preparer where it lacks it (`run-board-sound-wait.ts` → `held_part`): the start asked for its opening
// with its theme and waited, so a launch's opening is at hand unless that ask failed. None with no theme
// shown.
function part_of<T>(context: Context, ask: PartAsk, resolve: () => T): T | undefined {
	const theme = context.shown()

	begun(context)
	if (theme === undefined) return undefined

	return held_part(context.asked_parts, theme, ask, resolve)
}

// A board's showing: what it shows, its voice, the board and the showing the preparer was asked for.
interface Context {
	shown: Shown
	voice: Voice
	board: Warming
	showing: Showing
	// The board's own parts asked of the preparer, by theme, part and length (`held_part`).
	asked_parts: PartAsks
	// The showing shown when last looked at (`begun`, `showing_key`).
	seen: string | undefined
	// The parts a showing asks with its theme, from the start on (`started`).
	parts: StartParts | undefined
	// The theme begun whose ending is still to be asked ahead (`warmed`).
	ahead: Theme | undefined
}

function theme_of({ shown, voice, board, showing }: Context): Theme | undefined {
	return unready(shown, voice, board, showing)
}

// Whether the shown theme's showing waits on the preparer: the board shows the mark meanwhile.
function is_waiting(context: Context): boolean {
	const { showing } = context
	const theme = theme_of(context)

	return theme !== undefined && showing.key === showing_key(theme) && showing.stage === 'asked'
}

// Whether the shown theme's showing is still to be made ready, the sound switch on — the board asks,
// under a probe, whether its sounds are missing and shows the mark first if so (`run-board-spin.ts`),
// and a demo key's effect waits for it (`run-board-theme-demo-held.ts`). A showing whose production
// failed is not: it stays silent, its failure told for a while (`failed_of`), until it is shown again.
function is_first(context: Context): boolean {
	const theme = theme_of(context)
	const { showing } = context
	const is_failed = showing.key === showing_key(theme) && showing.stage === 'failed'

	return theme !== undefined && !is_failed
}

// Whether making the shown theme ready waits on the preparer, which it is asked of.
function preparing(context: Context): boolean {
	const theme = theme_of(context)

	if (theme === undefined) return false
	advanced(theme, context.voice, context.board, context.showing)

	return is_waiting(context)
}

// The start: its theme asked of the preparer, whatever the store holds — one path, the preparer
// started with the board — and waited for with the parts its start waits for, so one production makes
// them ready and the start's wait ends once (`run-board-live-sound.ts` → `ready`); a stored theme is
// answered ready at once, and one with no preparer to start fails at once. Its ending is asked ahead
// beside them. With no theme shown, or the sound off, nothing is asked and nothing waits.
function launched(context: Context): boolean {
	const theme = theme_of(context)

	if (theme === undefined) return false
	const parts = context.parts?.(theme)

	asked(context.showing, theme, parts?.waited)
	asked_ahead(theme, parts)

	return true
}

// The start's `preparing`, its showings asking `parts` with their theme from here on.
function started(context: Context, parts: StartParts): boolean {
	context.parts = parts

	return launched(context)
}

// A failed ask of a ROW's, a PROGRESS's or a part's sound (`run-board-sound-wait.ts`) told by the
// showing's one failure, fresh: one already shown stays, its end moved on.
function noted(showing: Showing): void {
	showing.failure = { from_ms: undefined }
}

// The failure the board tells of while a theme is shown, the sound switch on: its showing's production
// failed, or a sound it asked of the preparer since.
function failed_of(context: Context): Failure | undefined {
	const is_told = context.shown() !== undefined && is_sounding(context.board.keys)

	return is_told ? context.showing.failure : undefined
}

// The shown theme made ready (`settled`), then the ending of a showing begun asked ahead — behind the
// showing's own ask, so a switch's wait is not made longer by it. A probe asks nothing.
function warmed(context: Context): void {
	begun(context)
	const theme = theme_of(context)

	if (theme !== undefined) settled(theme, context.voice, context.board, context.showing)
	if (context.ahead === undefined || run_board_sound_wav.is_probing()) return
	asked_ahead(context.ahead, context.parts?.(context.ahead))
	context.ahead = undefined
}

function context_of(shown: Shown, voice: Voice, board: Warming): Context {
	const showing = showing_of()

	return {
		shown,
		voice,
		board,
		showing,
		asked_parts: part_asks_of([], () => {
			noted(showing)
		}),
		seen: showing_key(shown()),
		parts: undefined,
		ahead: undefined,
	}
}

// The shown theme's own sounds made ready once per showing, and whether that would render or waits on
// the preparer; the start waits for the preparer's answer (`run-board-live-sound.ts` → `ready`).
function readied(shown: Shown, voice: Voice, board: Warming): Readied {
	const context = context_of(shown, voice, board)

	// The board's thread synthesizes nothing: every sound it lacks is the preparer's to make.
	run_board_sound_wav.withhold(() => true)
	run_board_sound_prepare_book.want(() => is_sounding(board.keys))

	return {
		voiced: () => voiced(shown, voice, board, context.showing),
		preparing: () => preparing(context),
		start: (parts) => started(context, parts),
		failure: () => failed_of(context),
		noted: () => {
			noted(context.showing)
		},
		warm_theme: () => {
			warmed(context)
		},
		is_first_showing: () => is_first(context),
		is_waiting: () => is_waiting(context),
		until_ready: async () => {
			if (is_waiting(context)) await context.showing.answered
		},
		part: (name, ms, resolve) => part_of(context, [name, ms], resolve),
	}
}

const run_board_sound_showing = { is_sounding, readied, warm }

export { run_board_sound_showing, type Readied, type Shown, type Voice, type Warming }
