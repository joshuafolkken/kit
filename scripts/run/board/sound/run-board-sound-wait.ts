import { run_board_theme_defs, type Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import { run_board_sound_prepare_ask, type Ask, type PartAsk } from './run-board-sound-prepare-ask'
import { run_board_sound_prepare_book, type Outcome } from './run-board-sound-prepare-book'
import type { EventKind, TypingSound } from './run-board-sound-typing'
import { run_board_sound_wav } from './run-board-sound-wav'

// A live board's thread synthesizes no sound (`run-board-sound-showing.ts` → `readied`): a ROW's,
// PROGRESS's or part's sound the store lacks is asked of the preparer, and what needs it waits for its
// answer, with no cap: it starts with its sound once the preparer has it ready, and without it only
// once the preparation failed — the answer `failed`, no preparer that could start, the preparer silent
// for `SILENCE_MS` or gone (`run-board-sound-prepare-book.ts`). An arriving event waits as it arrives
// (`run-board-theme-held.ts`), a demo key's effect as it is pressed (`run-board-theme-demo-held.ts`);
// the ending at exit waits before it starts, bounded (`run-board-theme-run.ts` → `play_leaving`). A
// sound resolved for an event or a part is read with every render held back, so one still missing
// sounds nothing. With the sound switch off, or the shown theme's own sounds not made ready yet (its
// first showing), nothing waits and nothing changes.

const { THEME_DEFS } = run_board_theme_defs
const { held, is_probing } = run_board_sound_wav

// The board the waits are for: the theme it voices while its sound switch is on and its showing is
// made ready (`run-board-sound-showing.ts` → `voiced`), and where a failed ask is told — the showing's
// failure mark (`run-board-sound-showing.ts` → `noted`).
interface WaitBoard {
	theme: () => Theme | undefined
	failed?: (() => void) | undefined
}

// The theme whose sounds wait on the preparer now; none where nothing waits, or under a probe.
function waiting_theme(board: WaitBoard): Theme | undefined {
	if (is_probing()) return undefined

	return board.theme()
}

// `ask` asked of the preparer, a failed answer told to `failed`.
async function told_ask(ask: Ask, failed: (() => void) | undefined): Promise<Outcome> {
	const outcome = await run_board_sound_prepare_book.ask(ask)

	if (outcome === 'failed') failed?.()

	return outcome
}

// `state` answered once the preparer answers `ask`, a failure told to the board.
async function answered(
	board: WaitBoard,
	ask: Ask,
	state: { is_answered: boolean },
): Promise<void> {
	await told_ask(ask, board.failed)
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

	if (!held(() => score[kind](letters, text)).is_missing) return undefined
	const key = score.key(kind, letters, text)
	const state = { is_answered: false }

	void answered(
		board,
		run_board_sound_prepare_ask.sound_ask(theme, { kind, letters, text, key }),
		state,
	)

	return () => state.is_answered
}

// A part's wait before it starts: none where its sound is at hand or nothing waits, else one settled
// once the preparer answers its ask.
function part_wait(
	board: WaitBoard,
	name: 'opening' | 'ending',
	ms: number,
): Promise<unknown> | undefined {
	const theme = waiting_theme(board)

	if (theme === undefined) return undefined
	const { score } = THEME_DEFS[theme]

	if (!held(() => score.part(name, ms)).is_missing) return undefined

	return told_ask(run_board_sound_prepare_ask.part_ask(theme, [name, ms]), board.failed)
}

// A board's part asks of the preparer, by id: each asked once, and those answered failed — the store
// not writable, the preparer gone or silent — asked again once their theme is shown again (`retried`),
// the rule a theme's own sounds follow; never on every frame, which a read-only store would turn into an
// ask a frame. A failure is told where `noted` is given (`WaitBoard` → `failed`).
interface PartAsks {
	asked: Set<string>
	failed: Set<string>
	noted?: (() => void) | undefined
}

function part_asks_of(ids: Iterable<string> = [], noted?: () => void): PartAsks {
	return { asked: new Set(ids), failed: new Set(), noted }
}

// `ask` asked of the preparer, kept among `asks`' failed ones where it is answered so.
async function failure_noted(asks: PartAsks, ask: Ask): Promise<void> {
	if ((await told_ask(ask, asks.noted)) === 'failed') asks.failed.add(ask.id)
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
	const { value, is_missing } = held(resolve)
	const ask = run_board_sound_prepare_ask.part_ask(theme, part)

	if (is_missing && !asks.asked.has(ask.id)) {
		asks.asked.add(ask.id)
		void failure_noted(asks, ask)
	}

	return value
}

// An event's sound resolved: a NOTICE's, a ROW's or a PROGRESS's — a demo key's too — with every
// render held back: one still missing sounds nothing.
function event_sound<T>(resolve: () => T): T | undefined {
	return held(resolve).value
}

function waits_of(board: WaitBoard): Pick<TypingSound, 'wait_event' | 'wait_part'> {
	return {
		wait_event: (kind, letters, text) => event_wait(board, kind, letters, text),
		wait_part: async (name, ms) => await part_wait(board, name, ms),
	}
}

const run_board_sound_wait = {
	event_sound,
	held_part,
	part_asks_of,
	retried,
	waits_of,
}

export { run_board_sound_wait, type PartAsks, type WaitBoard }
