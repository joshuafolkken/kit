import { run_board_sound_prepare_ask, type Ask, type PartAsk } from './run-board-sound-prepare-ask'
import { run_board_sound_prepare_book } from './run-board-sound-prepare-book'
import type { EventKind, TypingSound } from './run-board-sound-typing'
import { run_board_sound_wav } from './run-board-sound-wav'
import { run_board_theme_defs, type Theme } from './run-board-theme-defs'

// Where a preparer renders for a live board (`run-board-sound-prepare-thread.ts`), the board's thread
// synthesizes no ROW or PROGRESS sound and no part: a sound the store lacks is asked of the preparer,
// and what needs it waits for its answer — at most `WAIT_CAP_MS`, below notice, then it starts without
// that sound, which the preparer still stores for next time. An arriving event waits as it arrives
// (`run-board-theme-held.ts`); the ending at exit waits before it starts (`run-board-theme-keys.ts`).
// A sound resolved for an event or a part is resolved with every render held back, so one still
// missing sounds nothing rather than render here. A demo key never waits: its event and its part resolve
// as on a board without a preparer. With no preparer, the sound switch off, or the shown theme's own
// sounds still held back (its first showing), nothing waits and nothing changes.

const { THEME_DEFS } = run_board_theme_defs
const { can_prepare } = run_board_sound_prepare_book
const { is_holding, would_render } = run_board_sound_wav
const { WAIT_CAP_MS } = run_board_sound_prepare_ask

// The board the waits are for: the theme it voices while its sound switch is on, and its clock.
interface WaitBoard {
	theme: () => Theme | undefined
	// None: nothing waits for a part (a test's board).
	sleep?: ((ms: number) => Promise<void>) | undefined
}

// The theme whose sounds wait on the preparer now; none where nothing waits.
function waiting_theme(board: WaitBoard): Theme | undefined {
	if (!can_prepare() || is_holding()) return undefined

	return board.theme()
}

// `state` answered once the preparer answers `ask`.
async function answered(ask: Ask, state: { is_answered: boolean }): Promise<void> {
	await run_board_sound_prepare_book.ask(ask)
	state.is_answered = true
}

// An arriving ROW's or PROGRESS's wait: none where its sound is at hand (or for a NOTICE, made ready
// with its theme), else one ask of the preparer — shared by every event of the same sound — and a check
// true once it answered, ready or failed.
function event_wait(
	board: WaitBoard,
	kind: EventKind,
	letters: number,
	text: string,
): (() => boolean) | undefined {
	const theme = waiting_theme(board)

	if (theme === undefined || kind === 'notice') return undefined
	const { score } = THEME_DEFS[theme]

	if (!would_render(() => score[kind](letters, text))) return undefined
	const key = score.key(kind, letters, text)
	const state = { is_answered: false }

	void answered(run_board_sound_prepare_ask.sound_ask(theme, { kind, letters, text, key }), state)

	return () => state.is_answered
}

// A part's wait before it starts: none where its sound is at hand or nothing waits, else one settled
// once the preparer answers its ask or `WAIT_CAP_MS` pass.
function part_wait(
	board: WaitBoard,
	name: 'opening' | 'ending',
	ms: number,
): Promise<unknown> | undefined {
	const theme = waiting_theme(board)
	const { sleep } = board

	if (theme === undefined || sleep === undefined) return undefined
	const { score } = THEME_DEFS[theme]

	if (!would_render(() => score.part(name, ms))) return undefined
	const ask = run_board_sound_prepare_ask.part_ask(theme, [name, ms])

	return Promise.race([run_board_sound_prepare_book.ask(ask), sleep(WAIT_CAP_MS)])
}

// A board's part asks of the preparer, by id: each asked once, and those answered failed — the store
// not writable, the preparer gone or silent — asked again once their theme is shown again (`retried`),
// the rule a theme's own sounds follow; never on every frame, which a read-only store would turn into an
// ask a frame.
interface PartAsks {
	asked: Set<string>
	failed: Set<string>
}

function part_asks_of(ids: Iterable<string> = []): PartAsks {
	return { asked: new Set(ids), failed: new Set() }
}

// `ask` asked of the preparer, kept among `asks`' failed ones where it is answered so.
async function failure_noted(asks: PartAsks, ask: Ask): Promise<void> {
	if ((await run_board_sound_prepare_book.ask(ask)) === 'failed') asks.failed.add(ask.id)
}

// `theme` shown again: its failed parts asked afresh when next needed.
function retried(asks: PartAsks, theme: Theme): void {
	for (const id of asks.failed) {
		if (!id.startsWith(`${theme}:`)) continue
		asks.failed.delete(id)
		asks.asked.delete(id)
	}
}

// What the store holds of a part, never rendered here: a missing one asked of the preparer once per
// theme, part and length in `asks` — as the screen's size sets a new length, or a theme is switched to,
// its parts are asked ahead of their playing — and skipped meanwhile.
function held_part<T>(
	asks: PartAsks,
	theme: Theme,
	part: PartAsk,
	resolve: () => T,
): T | undefined {
	const { value, is_missing } = run_board_sound_wav.held(resolve)
	const ask = run_board_sound_prepare_ask.part_ask(theme, part)

	if (is_missing && !asks.asked.has(ask.id)) {
		asks.asked.add(ask.id)
		void failure_noted(asks, ask)
	}

	return value
}

// An event's sound resolved: a ROW's or a PROGRESS's with every render held back where a preparer
// renders for the board — one still missing sounds nothing — unless a demo key started it.
function event_sound<T>(kind: EventKind, is_key: boolean, resolve: () => T): T | undefined {
	if (kind === 'notice' || is_key || !can_prepare()) return resolve()

	return run_board_sound_wav.held(resolve).value
}

function waits_of(board: WaitBoard): Pick<TypingSound, 'wait_event' | 'wait_part'> {
	return {
		wait_event: (kind, letters, text) => event_wait(board, kind, letters, text),
		wait_part: (name, ms): Promise<unknown> | undefined => part_wait(board, name, ms),
	}
}

const run_board_sound_wait = {
	event_sound,
	failure_noted,
	held_part,
	part_asks_of,
	retried,
	waits_of,
}

export { run_board_sound_wait, type PartAsks, type WaitBoard }
