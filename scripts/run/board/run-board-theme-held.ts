import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import { run_board_theme_events, type BoardEvent } from './run-board-theme-events'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'
import type { TypingLine } from './run-board-type-rows'

// The events a theme run's rows start, held until their sounds exist (`run-board-sound-wait.ts`): a ROW
// or a PROGRESS whose sound the store lacks waits as it arrives, for the preparer's answer or
// `WAIT_CAP_MS` from its arrival, whichever comes first, and starts then — its picture and its sound
// together, its timeline the same, its start tick the later one. Held events are released strictly in
// the order they arrived, and an event that needs no wait but arrived behind a held one waits behind it:
// each is added to the timeline by the priority rules (`run-board-theme-events.ts` → `added`) in the
// same order as on a board where nothing waits, so no event's cut changes but by the shift. An event
// released as it arrives keeps its own start, so a board where nothing waits — no preparer, the sound
// off, every sound stored, demo mode, whose real events sound nothing — is today's.

const { WAIT_CAP_MS } = run_board_sound_prepare_ask
const { added, event_of } = run_board_theme_events

// An event waiting to be added: until when at most, and whether its sound's ask is answered.
interface HeldEvent {
	event: BoardEvent
	until_ms: number
	is_answered: () => boolean
}

function answered_now(): boolean {
	return true
}

function is_due(held: HeldEvent, now_ms: number): boolean {
	return held.is_answered() || now_ms >= held.until_ms
}

// The events the newly typing `lines` start that are neither on the timeline nor held, in start order.
function fresh_of(run: ThemeRun, lines: ReadonlyArray<TypingLine>): Array<BoardEvent> {
	const known = [...run.events, ...(run.held ?? []).map((held) => held.event)]
	const seen = new Set(known.map((event) => event.key))
	const origin = run.origin_ms ?? 0

	return lines
		.map((line) => event_of(line, origin))
		.filter((event): event is BoardEvent => event !== undefined && !seen.has(event.key))
		.toSorted((first, second) => first.start - second.start)
}

// How many held events lead the queue due by `now_ms`: up to the first still waiting.
function due_count(held: ReadonlyArray<HeldEvent>, now_ms: number): number {
	const waiting = held.findIndex((each) => !is_due(each, now_ms))

	return waiting === -1 ? held.length : waiting
}

// The held events due by `now_ms` added in order, up to the first still waiting; one that waited past
// its arrival starts no sooner than the tick it is released on.
function release(run: ThemeRun, now_ms: number, is_arrival = false): void {
	const held = run.held ?? []
	const tick = run_board_theme_run.tick_at(run, now_ms)
	const lasts = run_board_theme_run.lasts_of(run)
	const count = due_count(held, now_ms)

	for (const { event } of held.slice(0, count)) {
		const start = is_arrival ? event.start : Math.max(event.start, tick)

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
		until_ms: now_ms + WAIT_CAP_MS,
		is_answered:
			wait?.(event.name, run_board_theme_events.letters_of(event.text), event.text) ?? answered_now,
	}))

	run.held = [...(run.held ?? []), ...arriving]
	release(run, now_ms, run.held.length === arriving.length)
}

const run_board_theme_held = { observe, release }

export { run_board_theme_held, type HeldEvent }
