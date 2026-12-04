import type { KeyReading } from './run-board-keys'
import type { Failure } from './run-board-preparing'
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
import type { Theme } from './run-board-theme-defs'
import type { ShowingParts } from './run-board-theme-opening-ms'

// A theme's showing made ready (`run-board-live-sound.ts` → `trill_of`): its own sounds resolved once
// per showing, and whether that would render — the board then shows the preparing mark first
// (`run-board-spin.ts`). Where a preparer renders for the board (`run-board-sound-prepare-thread.ts`),
// the board's thread renders none of a showing's own sounds: the start asks the preparer for its theme
// whatever the store holds, and waits for the answer (`launched`); a later showing whose sounds the
// store holds is made ready at once, as it always was; one that lacks any asks the preparer and waits,
// under the mark and with the theme's sounds skipped, never played late; once the preparer is done, the
// showing reads them and sounds from then on. A failed production leaves the showing silent, its
// failure told in the mark's box for a while (`run-board-preparing.ts` → `FAILED`); the next showing
// asks again. The start asks for its opening with its theme; it and every later showing begun ask for
// the theme's ending ahead, which nothing waits for. A showing the preparer made ready asks it
// for a part whose track is missing too (its length is the screen's), and skips that part meanwhile.
// With the sound switch off nothing is made ready and no mark or failure shows; switching it on is a
// showing like any other.

const { desk_of } = run_board_sound_desk
const { can_prepare } = run_board_sound_prepare_book
const { held_part, part_asks_of, retried } = run_board_sound_wait

// The theme the board shows this moment, none while it shows none.
type Shown = () => Theme | undefined

// The board a theme is warmed for: its player and its keys.
interface Warming {
	player?: BoardPlayer | undefined
	keys?: KeyReading | undefined
}

// The theme a board voices, and the last one its own sounds were made ready for.
interface Voice {
	theme: Theme | undefined
	warmed: Theme | undefined
}

// Where a showing the preparer makes ready stands: asked of it, made ready by it, or failed.
type Stage = 'asked' | 'ready' | 'failed'

// The parts a showing of a theme asks of the preparer with it (`run-board-theme-opening-ms.ts`).
type StartParts = (theme: Theme) => ShowingParts

// The showing the preparer was asked for: its theme, its stage and the wait for its answer; the failure
// the board tells of where its production failed.
interface Showing {
	theme: Theme | undefined
	stage: Stage | undefined
	answered: Promise<void>
	failure: Failure | undefined
}

interface Readied {
	preparing: () => boolean
	start: (parts: StartParts) => boolean
	failure: () => Failure | undefined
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

function showing_of(): Showing {
	return {
		theme: undefined,
		stage: undefined,
		answered: Promise.resolve(),
		failure: undefined,
	}
}

// The showing forgotten, and its failure with it: the theme's next showing asks afresh.
function forgot(showing: Showing): void {
	showing.theme = undefined
	showing.failure = undefined
}

// The theme shown whose own sounds are still to be made ready, none once they are — or while the
// sound switch is off: a board that plays nothing renders nothing and shows no mark; its showing is
// forgotten, so switching the sound on asks afresh.
function unready(shown: Shown, voice: Voice, board: Warming, showing: Showing): Theme | undefined {
	const theme = shown()

	if (!is_sounding(board.keys)) forgot(showing)

	return theme === voice.warmed || !is_sounding(board.keys) ? undefined : theme
}

function is_missing(theme: Theme, board: Warming): boolean {
	return run_board_sound_wav.would_render(() => {
		warm(theme, board)
	})
}

// The failure a failed production leaves for the board to tell of; none for a preparer dropped — the
// board renders on its own thread then, under the mark, as a board without one — or for one ready.
function failure_of(outcome: Outcome): Failure | undefined {
	return outcome === 'failed' && can_prepare() ? { from_ms: undefined } : undefined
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
	const [outcome] = await Promise.all([asked_theme, ...asks])

	if (showing.theme !== theme || showing.stage !== 'asked') return
	showing.stage = outcome
	showing.failure = failure_of(outcome)
}

// The preparer asked for `theme`, with the `parts` the start waits for with it: the showing waits for
// its answer.
function asked(showing: Showing, theme: Theme, parts: ReadonlyArray<PartAsk> = []): void {
	showing.theme = theme
	showing.stage = 'asked'
	showing.failure = undefined
	showing.answered = answer(showing, theme, parts)
}

// `theme`'s parts asked ahead of their playing where a preparer renders for the board — its ending —
// each its own ask that nothing waits for, so no mark and no failure is told of it: the exit's wait
// joins it (`run-board-sound-wait.ts` → `part_wait`).
function asked_ahead(theme: Theme, parts: ShowingParts | undefined): void {
	if (!can_prepare()) return
	const ahead = parts?.ahead ?? []

	for (const part of ahead) {
		void run_board_sound_prepare_book.ask(run_board_sound_prepare_ask.part_ask(theme, part))
	}
}

// `theme` made ready with every render held back, then ready from here on: what the store holds is
// read, and anything gone from it since is skipped rather than rendered here.
// Whether it met a sound it held back.
function warm_held(theme: Theme, voice: Voice, board: Warming): boolean {
	const { is_missing: is_lacking } = run_board_sound_wav.held(() => {
		warm(theme, board)
	})

	voice.warmed = theme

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
	const is_new = showing.theme !== theme

	if (is_new && is_missing(theme, board)) asked(showing, theme)
	else if (is_new) stored(theme, voice, board, showing)
	else if (showing.stage === 'ready') warm_held(theme, voice, board)
}

// The shown theme made ready: by the preparer where one renders for the board, else on this thread.
// A probe (the mark's question, `run-board-spin.ts`) only notes what is missing: it asks nothing and
// makes nothing ready.
function settled(theme: Theme, voice: Voice, board: Warming, showing: Showing): void {
	if (can_prepare() && !run_board_sound_wav.is_probing()) {
		advanced(theme, voice, board, showing)

		return
	}

	warm(theme, board)
	// A probe renders nothing, so the theme is not ready after one.
	if (!run_board_sound_wav.is_probing()) voice.warmed = theme
}

// Whether the board's thread holds back the shown theme's sounds: a preparer renders what it lacks,
// and the showing is not made ready yet. Its events and parts then sound nothing rather than render
// (`run-board-sound-wav.ts` → `withhold`).
function is_withheld(shown: Shown, voice: Voice, board: Warming, showing: Showing): boolean {
	return can_prepare() && unready(shown, voice, board, showing) !== undefined
}

// Whether `ask` is the launch's opening — the launch theme's, the first resolved for real; a theme
// switched to is never the launch's — resolved as on a board without
// a preparer — a length not stored is rendered on this thread in the first frame's `before_write`
// (`run-board-spin.ts` → `warmed`), under the loading box, which stays until that frame is written — and
// played on that start. A probe or a held resolve consumes nothing; every later opening is the board's own.
function is_launch_opening(context: Context, [name]: PartAsk): boolean {
	const is_launch = context.launch === context.shown() && name === 'opening'

	if (is_launch && !run_board_sound_wav.is_holding()) context.launch = undefined

	return is_launch
}

// Whether the board's own part is held back here: a preparer renders for the board, and it is not the
// launch's opening.
function is_held_here(context: Context, ask: PartAsk): boolean {
	return can_prepare() && !is_launch_opening(context, ask)
}

// A showing begun — the shown theme another than when last looked at, or the sound switched back on:
// the preparer started where none runs, as the start starts it (`launched`), its ending asked ahead,
// and its parts whose ask failed are asked again as they are next needed
// (`run-board-sound-wait.ts` → `retried`), as its own sounds are.
function begun(context: Context): void {
	// The sound switched on is a showing like any other: none is shown while it is off.
	const theme = is_sounding(context.board.keys) ? context.shown() : undefined

	if (theme === context.seen) return
	context.seen = theme
	if (theme === undefined) return
	run_board_sound_prepare_book.ahead()
	retried(context.asked_parts, theme)
	context.ahead = theme
}

// A part's sound where a preparer renders for the board — a demo key's alike — held, and asked ahead
// (`run-board-sound-wait.ts` → `held_part`). Without a preparer, resolved as every sound is.
function part_of<T>(context: Context, ask: PartAsk, resolve: () => T): T | undefined {
	const theme = context.shown()

	begun(context)
	if (theme === undefined || !is_held_here(context, ask)) return resolve()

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
	// The theme the board launched in, until its opening is resolved (`is_launch_opening`).
	launch: Theme | undefined
	// The theme shown when last looked at (`begun`).
	seen: Theme | undefined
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

	return theme !== undefined && showing.theme === theme && showing.stage === 'asked'
}

// Whether the shown theme's showing is still to be made ready — the board asks, under a probe, whether
// that would render on its thread and shows the mark first if so (`run-board-spin.ts`): a stored
// showing's parts of a new length render there, marked, as on any day. A showing whose production
// failed is not, while a preparer renders for the board: it stays silent, its failure told for a while
// (`failed_of`), until it is shown again. A board that dropped its preparer renders it here, marked, as a board without one.
function is_first(context: Context): boolean {
	const theme = context.shown()
	const { showing } = context
	const is_failed = showing.theme === theme && showing.stage === 'failed'

	return theme !== context.voice.warmed && !(is_failed && can_prepare())
}

// Whether making the shown theme ready would render, or waits on the preparer, which it is asked of.
function preparing(context: Context): boolean {
	const theme = theme_of(context)

	if (theme === undefined) return false
	if (!can_prepare()) return is_missing(theme, context.board)
	advanced(theme, context.voice, context.board, context.showing)

	return is_waiting(context)
}

// The start where a preparer renders for the board: its theme asked of it, whatever the store holds —
// one path, the preparer started with the board — and waited for with the parts its start waits for,
// so one production makes them ready and the start's wait ends once (`run-board-live-sound.ts` →
// `ready`); a stored theme is answered ready at once. Its ending is asked ahead beside them. Elsewhere,
// as any showing: no wait where nothing would render, and nothing asked.
function launched(context: Context): boolean {
	const theme = theme_of(context)

	if (theme === undefined || !can_prepare()) return preparing(context)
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

// The failure the shown theme's showing tells of: its production failed while a preparer renders for
// the board, the sound switch on.
function failed_of(context: Context): Failure | undefined {
	const { showing } = context

	return showing.stage === 'failed' && theme_of(context) === showing.theme
		? showing.failure
		: undefined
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
	const launch = shown()

	return {
		shown,
		voice,
		board,
		showing: showing_of(),
		asked_parts: part_asks_of(),
		launch,
		seen: launch,
		parts: undefined,
		ahead: undefined,
	}
}

// The shown theme's own sounds made ready once per showing, and whether that would render or waits on
// the preparer; the start waits for the preparer's answer (`run-board-live-sound.ts` → `ready`).
function readied(shown: Shown, voice: Voice, board: Warming): Readied {
	const context = context_of(shown, voice, board)

	run_board_sound_wav.withhold(() => is_withheld(shown, voice, board, context.showing))
	run_board_sound_prepare_book.want(() => is_sounding(board.keys))

	return {
		preparing: () => preparing(context),
		start: (parts) => started(context, parts),
		failure: () => failed_of(context),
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
