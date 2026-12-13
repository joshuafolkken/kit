import type {
	Channel,
	ChannelName,
	Span,
	ThemeLayout,
	ThemeOwn,
	ThemeState,
	ThemeTimeline,
	TimelineMessage,
} from './run-board-theme-host-types'

// The theme host's event state (joshuafolkken/kit#8917), ported from the confirmed theme demo: from a
// timeline of notices, progress lines and lanes added, the state of each typed place at a tick.

const TICK_MS = 50
// A microsecond: how near a moment a frame's time read off the clock counts as at it (`read_ms`).
const CLOCK_GRAIN_MS = 0.001
// A place with no message yet: finished this long ago, started this long before.
const FAR = 9999
// A NOTICE's effect builds for four seconds before it peaks, whatever the notice says: the same
// messages, timed by that many ticks in place of their text's length.
const PEAK_TICKS = 80
// Normal display between two plays of an event; its ticks count from NORMAL_FROM.
const GAP_TICKS = 40
const NORMAL_FROM = 5000
// The board's typing pace, a letter a tick, where a theme, an event kind or an action sets none of its
// own (`ThemeModule.letter_ms`, `letters_at`).
const LETTER_MS = TICK_MS
// A PROGRESS or ROW effect returns to the board at its own ending: no extra linger.
const LINGER = 0
// The notice's trace: an inverse bar lies over the text for a second, three times, a second apart,
// from the peak; the NOTICE's whole effect outlasts the third bar by a second.
const TRACE_ON = 20
const TRACE_EVERY = 40
const TRACE_END = TRACE_EVERY + TRACE_EVERY + TRACE_ON
const NOTICE_TAIL = 20
const NOTICE_END = TRACE_END + NOTICE_TAIL

// Where a place types, the moment in ticks (with its fraction) it is read at, its letters' pace, and the
// ticks after a message starts that its typing starts (`ThemeModule.notice_typed_from`).
interface Timing {
	span: Span
	time: number
	letter_ms?: number | undefined
	delay?: number | undefined
}

// `time` ticks in whole milliseconds: a frame drawn at a step's boundary is past it however the ticks'
// fraction rounded.
function ms_of(time: number): number {
	return Math.round(time * TICK_MS)
}

// `time` ticks in ms as a picture reads it: a frame woken for a moment is drawn at it, but its time,
// read back off a clock counted from a far origin, can land a hair before it. Read within the clock's
// grain of a moment, a frame is at it, whatever the moment's fraction of a millisecond — a period that
// is no whole number of them, a moment an effect worked out.
function read_ms(time: number): number {
	return time * TICK_MS + CLOCK_GRAIN_MS
}

// `time` as a picture reads it (`read_ms`), in ticks: an effect that returns a moment of its own from
// `next_change` draws by it, so the frame woken for that moment shows what changes there.
function read_time(time: number): number {
	return read_ms(time) / TICK_MS
}

// The step of a period `period_ms` long that `time` ticks fall in, counted from the time's own zero: an
// effect with a period of its own reads it, so each step lands on its own moment, not on a tick.
function step_of(time: number, period_ms: number): number {
	return Math.floor(read_ms(time) / period_ms)
}

// The time in ticks the next step after `time`'s starts (`ThemeModule.next_change`).
function step_after(time: number, period_ms: number): number {
	return ((step_of(time, period_ms) + 1) * period_ms) / TICK_MS
}

// The one typing every place shares: the letters showing `time` ticks after a typing starts (none
// before it), `lead` of them at once, then one more every `letter_ms`, each on its own moment — so
// letters that fall in one tick appear one at a time across it. A theme's own typing passes its pace;
// the default is the board's.
function letters_at(time: number, letter_ms = LETTER_MS, lead = 1): number {
	return time < 0 ? 0 : step_of(time, letter_ms) + lead
}

// The ticks typing `letters` takes as `letters_at` types them, `lead` at once: from the tick it starts
// through the tick whose boundary shows the last letter; none for no letters.
function typing_ticks(letters: number, letter_ms = LETTER_MS, lead = 1): number {
	if (letters <= 0) return 0

	return Math.ceil((Math.max(0, letters - lead) * letter_ms - CLOCK_GRAIN_MS) / TICK_MS) + 1
}

function total_of(text: string, span: Span): number {
	return Math.min(span.end - span.x - 1, text.length)
}

function message_total(message: TimelineMessage, span: Span): number {
	return message.ticks ?? total_of(message.text, span)
}

type Aged = Pick<Channel, 'age' | 'lapse' | 'start' | 'start_tick' | 'tick' | 'time'>

// A place's moment `start` read `time` ticks in: the tick it falls in, the whole ticks since it and the
// share of the current one gone by, and the run's time and tick on the place's own ticks — the one
// place an effect's age is worked out. A whole start keeps the run's time as it is, to the bit.
function aged(start: number, time: number): Aged {
	const start_tick = Math.floor(start)
	const own_time = time - (start - start_tick)
	const since = time - start
	const age = Math.floor(since)

	return { start, start_tick, age, lapse: since - age, time: own_time, tick: Math.floor(own_time) }
}

function unstarted(name: ChannelName, span: Span, time: number): Channel {
	const index = -1

	return {
		name,
		index,
		is_typing: false,
		length: 0,
		total: 0,
		cooled: FAR,
		...aged(-FAR, time),
		span,
		text: '',
		icon: undefined,
		letter_ms: LETTER_MS,
	}
}

type Typed = Pick<Channel, 'cooled' | 'is_typing' | 'length'>

// How much of `total` letters started `age` whole ticks and `since` ticks ago shows, and the whole ticks
// since the last showed (0 through the tick its boundary shows it, counting up from there). A typing
// not yet started (`since` below 0, a message waiting out its delay) is not typing: no cursor, no trill.
function typed_of(total: number, at: { since: number; age: number; letter_ms: number }): Typed {
	const length = Math.min(total, letters_at(at.since, at.letter_ms))
	const is_typing = length < total && at.since >= 0
	const done = at.age - typing_ticks(total, at.letter_ms) + 1

	return { length, is_typing, cooled: is_typing ? 0 : Math.max(0, done) }
}

// One place's typed state: which message, how much of it shows, and the ticks since it finished. A
// message is the place's from its own start; its typing, and the ages counted from it, `delay` ticks on.
function channel(name: ChannelName, messages: Array<TimelineMessage>, timing: Timing): Channel {
	const { span, time, letter_ms = LETTER_MS, delay = 0 } = timing
	const index = messages.findLastIndex(({ start }) => time >= start)
	const message = messages[index]

	if (!message) return unstarted(name, span, time)
	const total = message_total(message, span)
	const age = aged(message.start + delay, time)
	const since = time - age.start
	const typed = typed_of(total, { since, age: age.age, letter_ms })

	return {
		name,
		index,
		...typed,
		total,
		...age,
		span,
		text: message.text.slice(0, total),
		icon: message.icon,
		letter_ms,
	}
}

// The ticks the messages have spent typing by `tick` — a whole tick, the grid a count of busy ticks
// keeps whatever moment a message started at.
function typed_ticks(
	messages: Array<TimelineMessage>,
	span: Span,
	tick: number,
	letter_ms = LETTER_MS,
): number {
	let sum = 0

	for (const message of messages) {
		const ticks = typing_ticks(message_total(message, span), letter_ms)

		sum += Math.max(0, Math.min(Math.floor(tick - message.start) + 1, ticks))
	}

	return sum
}

// The NOTICE's messages built for `peak` ticks, the theme's own or the host's.
function held(messages: Array<TimelineMessage>, peak = PEAK_TICKS): Array<TimelineMessage> {
	return messages.map((message) => ({ ...message, ticks: peak }))
}

// The ticks the timeline's places have spent typing by `tick`, each at the theme's pace (`own`); the
// NOTICE's fixed build counts its ticks to the theme's peak whatever its letters' pace.
function ticks_of(
	layout: ThemeLayout,
	timeline: ThemeTimeline,
	tick: number,
	own: ThemeOwn = {},
): number {
	const notice = typed_ticks(held(timeline.notice, own.peak_ticks), layout.notice, tick)
	const paces = own.letter_ms ?? {}

	return (
		notice +
		typed_ticks(timeline.progress, layout.progress, tick, paces.progress) +
		typed_ticks(timeline.row, layout.row, tick, paces.row)
	)
}

// How many of a channel's messages have finished typing.
function finished(typed: Channel): number {
	if (typed.index < 0) return 0

	return typed.index + (typed.is_typing ? 0 : 1)
}

// An event's effect plays while its text types and for `tail` ticks after.
function active(typed: Channel, tail: number): boolean {
	return typed.index >= 0 && (typed.is_typing || typed.cooled < tail)
}

type Summary = Pick<ThemeState, 'done' | 'last_age' | 'last_start' | 'latest' | 'since'>

function summary_of(all: Array<Channel>, is_busy: boolean): Summary {
	const ended = all
		.filter((each) => each.index >= 0 && !each.is_typing)
		.toSorted((first, second) => first.cooled - second.cooled)
	let done = 0

	for (const each of all) done += finished(each)

	return {
		latest: ended[0]?.name,
		since: is_busy ? 0 : Math.min(...all.map((each) => each.cooled)),
		last_start: Math.max(...all.map((each) => each.start)),
		last_age: Math.min(...all.map((each) => each.age)),
		done,
	}
}

type Places = Pick<ThemeState, 'notice' | 'notice_text' | 'progress' | 'row'>

// The places typed `time` ticks into the timeline, each at the theme's pace (`own`). `notice` times
// the NOTICE's effect (to the theme's peak, a tick a step); `notice_text` is its text as it types.
function places_of(
	layout: ThemeLayout,
	timeline: ThemeTimeline,
	time: number,
	own: ThemeOwn,
): Places {
	const paces = own.letter_ms ?? {}
	const notice = held(timeline.notice, own.peak_ticks)

	return {
		notice: channel('notice', notice, { span: layout.notice, time }),
		notice_text: channel('notice', timeline.notice, {
			span: layout.notice,
			time,
			letter_ms: paces.notice,
			delay: own.notice_typed_from,
		}),
		progress: channel('progress', timeline.progress, {
			span: layout.progress,
			time,
			letter_ms: paces.progress,
		}),
		row: channel('row', timeline.row, { span: layout.row, time, letter_ms: paces.row }),
	}
}

// Everything an effect reads `time` ticks into the timeline (the tick and the share of it gone by; a
// whole tick where the run's smoothness is off), its places timed by the theme's pace and peak.
function state_of(
	layout: ThemeLayout,
	timeline: ThemeTimeline,
	time: number,
	own: ThemeOwn = {},
): ThemeState {
	const tick = Math.floor(time)
	const places = places_of(layout, timeline, time, own)
	const all = [places.notice, places.progress, places.row]
	const is_busy = all.some((each) => each.is_typing)
	const event = { ...timeline, total: ticks_of(layout, timeline, FAR, own) }

	return {
		tick,
		time,
		event,
		...places,
		all,
		busy: is_busy,
		busy_ticks: ticks_of(layout, timeline, tick, own),
		...summary_of(all, is_busy),
	}
}

// When the next letter of a place typing at `state` lands, in ticks as `state.time` — the layer draws
// then, so letters at a pace of their own land on their moments, a delayed typing's first too;
// Infinity where none types or waits to.
function next_letter(state: ThemeState): number {
	const places = [state.notice_text, state.progress, state.row]
	const typing = places.filter((each) => each.length < each.total)
	const moments = typing.map(
		(each) => each.start + step_after(state.time - each.start, each.letter_ms),
	)

	return Math.min(Infinity, ...moments)
}

const run_board_theme_host_state = {
	CLOCK_GRAIN_MS,
	FAR,
	GAP_TICKS,
	LETTER_MS,
	LINGER,
	NOTICE_END,
	NORMAL_FROM,
	PEAK_TICKS,
	TICK_MS,
	TRACE_END,
	TRACE_EVERY,
	TRACE_ON,
	active,
	channel,
	finished,
	held,
	letters_at,
	ms_of,
	next_letter,
	read_time,
	state_of,
	step_after,
	step_of,
	ticks_of,
	total_of,
	typed_ticks,
	typing_ticks,
}

export { run_board_theme_host_state }
