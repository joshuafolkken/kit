import { stripVTControlCharacters } from 'node:util'
import { issue_cite } from '#scripts/issue/issue-cite'

// The rk800 theme's ROW in one table, read by its picture (`run-board-theme-rk800-recon.ts`,
// `run-board-theme-rk800-scrub.ts`) and its sound (`run-board-sound-palettes-rk800.ts`) alike: the
// new lane's clues, read from the row's own words, and the moments of the investigation in shares
// of the lane's typing.
//
// Source (video JASyd9kQqnM, The Hostage): the clue analysis 214 to 224 s, one clue after another;
// the reconstruction 354 to 372 s — the head plays on to the yellow stretch at the track's end, the
// clue there is confirmed (its marker turns blue, 0/1 becomes 1/2), a second stretch shows at the
// track's start, the head rewinds to it (362 to 366 s) and that clue is confirmed as the scene
// completes (368.85 s). Chosen: the three shares.

// A clue's card: its bold heading and the thin line under it.
interface Card {
	title: string
	line: string
}

const LABEL = { lane: 'NEW LANE', state: 'STATE' }
const MARK = /^[A-Z]{2}$/u
// The lane's number in its row: the first word of digits alone — the columns before it carry a
// point or a unit.
const NUMBER = /(?<=^|\s)\d+(?=\s)/u
// What stands between a lane's number and its title: its priority and its kind's marker.
const LEAD = /^\s*(?:P\d\s+)?(?:(?:\*\*|BG)\s+)?/u

// The lane's title as its row writes it: what follows its number — from where the number itself
// stands, not where its digits first show in an earlier column — its priority and marker.
function title_of(text: string, number: ReturnType<RegExp['exec']>): string {
	if (number === null) return ''

	return text
		.slice(number.index + number[0].length)
		.replace(LEAD, '')
		.trim()
}

// The state the row starts with: its first word where that is a state's two capitals.
function mark_of(text: string): string {
	const [mark = ''] = text.split(/\s+/u, 1)

	return MARK.test(mark) ? mark : ''
}

// What the row's own words tell of the new lane, as clues: its number, the state the row starts
// with, its title. One they tell nothing for is left out.
function fields_of(row_text: string): Array<Card> {
	const text = stripVTControlCharacters(row_text).trim()
	const found = NUMBER.exec(text)
	const number = found?.[0] ?? ''
	const cards = [
		{ title: number === '' ? '' : issue_cite.plain_for('terminal', number), line: LABEL.lane },
		{ title: mark_of(text), line: LABEL.state },
		{ title: title_of(text, found), line: '' },
	]

	return cards.filter((each) => each.title !== '')
}

// The clue that carries the lane's number, where the row gives one.
function lane_card(cards: ReadonlyArray<Card>): Card | undefined {
	return cards.find((each) => each.line === LABEL.lane)
}

// The moments, in shares of the lane's typing: the head plays on to the track's end until
// `analysed` — the clues are all read before it, by `CLUES_READ` — and rests there, the clue's pin
// up from its arrival, as the game's head rests under its yellow marker (video JASyd9kQqnM: 0.7 to
// 1.2 s; 230.3 to 230.9 s, 358.8 to 359.8 s); the clue there is confirmed at `first`; the head is
// back at the track's start by `back`, and the clue there is confirmed as the lane has typed.
const MOMENTS = { analysed: 0.53, first: 0.75, back: 0.83 }
// Before the investigation the objective's menu stands in the panel
// (`run-board-theme-rk800-objective.ts`): until tick `full` of a ROW whose lane types long enough,
// a `share` of a shorter lane's letters, never under `least` — its fades keep four ticks.
const MENU_STAY = { full: 42, share: 0.3, least: 21 }

// The tick of a ROW of `letters` at which its investigation starts.
function lead_ticks(letters: number): number {
	const fitted = Math.round(letters * MENU_STAY.share)

	return Math.min(MENU_STAY.full, Math.max(MENU_STAY.least, fitted))
}

// The share of a clue's time the reticle takes to come onto it; the gauge fills over the rest. Chosen.
const CLUE_LAND = 0.25
// The stretches of the track the reconstruction's two clues stand on, as measured on it: the first
// at its end (360 s), the second at its start (367 s).
const STRETCHES = [
	{ from: 0.92, until: 1 },
	{ from: 0.03, until: 0.2 },
] as const

// Whether a clue's card is the lane's title: the one with no line under its heading.
function is_title(card: Card): boolean {
	return card.line === ''
}

// The share of the typing by which the last clue is read: ahead of `analysed`, so its card stands
// long enough to be read before the reconstruction takes the panel at `first`. Chosen.
const CLUES_READ = 0.45

// The share of the typing at which each of `count` clues is read, evenly up to `CLUES_READ`.
function clue_times(count: number): Array<number> {
	return Array.from({ length: count }, (_, index) => (CLUES_READ * (index + 1)) / count)
}

const run_board_theme_rk800_clues = {
	CLUE_LAND,
	MOMENTS,
	STRETCHES,
	clue_times,
	fields_of,
	is_title,
	lane_card,
	lead_ticks,
}

export { run_board_theme_rk800_clues }
export type { Card }
