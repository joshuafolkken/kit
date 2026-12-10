import type { TypingLine } from '#scripts/run/board/run-board-type-rows'
import { run_board_theme_events, type BoardEvent } from './run-board-theme-events'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'
import { run_board_theme_sound_demo } from './run-board-theme-sound-demo'

// The events a theme run's rows start, held until their sounds exist (`run-board-sound-wait.ts`): a ROW
// or a PROGRESS whose sound the store lacks waits as it arrives until the preparer answers — ready, or
// failed, which a preparer silent for `SILENCE_MS` is (`run-board-sound-prepare-book.ts`), so no event
// waits for good — and starts then: its picture and its sound together, its timeline the same, its start
// tick the later one. Held events are released strictly in the order they arrived, and an event that
// needs no wait but arrived behind a held one waits behind it: each is added to the timeline by the
// priority rules (`run-board-theme-events.ts` → `added`) in the same order as on a board where nothing
// waits, so no event's cut changes but by the shift. An event released as it arrives keeps its own
// start, so a board where nothing waits — the sound off, every sound stored, demo mode, whose real
// events sound nothing — is today's. A board with no preparer still asks: its ask fails as it is made,
// and the event is released on the next frame, held that one frame under the mark.

const { added } = run_board_theme_events

// An event waiting to be added, and whether its sound's ask is answered.
interface HeldEvent {
	event: BoardEvent
	is_answered: () => boolean
}

function answered_now(): boolean {
	return true
}

// The events the newly typing `lines` start that are neither on the timeline nor held, in start order.
function fresh_of(run: ThemeRun, lines: ReadonlyArray<TypingLine>): Array<BoardEvent> {
	const known = [...run.events, ...(run.held ?? []).map((held) => held.event)]

	return run_board_theme_events.fresh_of(known, lines, (at_ms) =>
		run_board_theme_run.moment_at(run, at_ms),
	)
}

// How many held events lead the queue due: up to the first still waiting.
function due_count(held: ReadonlyArray<HeldEvent>): number {
	const waiting = held.findIndex((each) => !each.is_answered())

	return waiting === -1 ? held.length : waiting
}

// The held events due added in order, up to the first still waiting; one that waited past its arrival
// starts no sooner than the moment it is released at, `now_ms`.
function release(run: ThemeRun, now_ms: number, is_arrival = false): void {
	const held = run.held ?? []
	const time = run_board_theme_run.time_at(run, now_ms)
	const lasts = run_board_theme_run.lasts_of(run)
	const count = due_count(held)

	for (const { event } of held.slice(0, count)) {
		const start = is_arrival ? event.start : Math.max(event.start, time)

		run.events = added(run.events, { ...event, start }, lasts)
	}

	run.held = held.slice(count)
}

// The events the newly typing `lines` start, each held where its sound waits on the preparer, then
// every one due added: on the run's timeline from its origin.
function observe(run: ThemeRun, lines: ReadonlyArray<TypingLine>, now_ms: number): void {
	run_board_theme_run.tick_at(run, now_ms)
	const wait = run.demo === undefined ? run.waits?.wait_event : undefined
	const arriving = fresh_of(run, lines).map((event) => ({
		event,
		// The event's text is its plain words already (`run-board-theme-events.ts` → `text_of`).
		is_answered:
			wait?.(event.name, run_board_theme_events.letters_of(event.text), event.text) ?? answered_now,
	}))

	run.held = [...(run.held ?? []), ...arriving]
	release(run, now_ms, run.held.length === arriving.length)
}

// Whether a demo key's effect, or the ending at exit, waits for its sound.
function is_keyed_or_leaving(run: ThemeRun): boolean {
	return run.demo?.waiting !== undefined || run.is_leaving === true
}

// Whether the run holds an effect for a sound the preparer makes: an arriving event, a demo key's effect,
// a sound demo's play or the ending at exit. The board shows the preparing mark meanwhile
// (`run-board-preparing.ts`); with nothing waiting — the sound off, every sound stored — it holds none,
// and with no preparer it holds one only until its failed answer, a frame.
function is_holding(run: ThemeRun): boolean {
	const is_waiting = is_keyed_or_leaving(run) || run_board_theme_sound_demo.is_preparing(run)

	return is_waiting || (run.held ?? []).length > 0
}

const run_board_theme_held = { is_holding, observe, release }

export { run_board_theme_held, type HeldEvent }
