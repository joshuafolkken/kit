// The BTTF time circuits' readout in the film's order and form (the OCT 26 1985 still of the
// time-circuit panel): `MON DD YYYY ●AM HH:MM` — the month in three capitals, the year, the AM/PM lamp
// between YEAR and HOUR and a twelve-hour clock. The film stacks the AM and PM lamps; one terminal row
// draws the lit one (`●`) with its label after it. A clock it cannot read keeps the width in dashes
// and its lamp unlit.

// A clock's character, whether it still spins, and the lamp part it is: the lit lamp, the unlit one,
// or the lamp's label.
interface ClockChar {
	ch: string
	is_spinning: boolean
	role?: LampRole
}

type LampRole = 'lamp' | 'off' | 'label'

interface Segment {
	text: string
	role?: LampRole
}

interface Reading {
	year: string
	month: string
	day: string
	hour: string
	minute: string
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const NO_MONTH = '---'
const NO_YEAR = '----'
const NO_TWO = '--'
const LAMP = '●'
const NOON = 12
// The year group is empty on a clock dated without its year.
const DATE = /(?<year>(?:\d{4}|-{4})-|)(?<month>\d\d|--)-(?<day>\d\d|--)/u
const TIME = /(?<hour>\d\d|--):(?<minute>\d\d|--)/u
// The readout's width with its year and without: `OCT 26 1985 ●AM 01:21`, `OCT 26 ●AM 01:21`.
const FULL_WIDTH = 21

function groups_of(pattern: RegExp, text: string): Record<string, string> {
	return pattern.exec(text)?.groups ?? {}
}

// The time circuits' dated clock (`YYYY-MM-DD HH:MM`, or a part of it) read into its parts.
function reading_of(text: string): Reading {
	const fallback = { year: '', month: NO_TWO, day: NO_TWO, hour: NO_TWO, minute: NO_TWO }
	const reading = { ...fallback, ...groups_of(DATE, text), ...groups_of(TIME, text) }

	return { ...reading, year: reading.year.slice(0, NO_YEAR.length) || NO_YEAR }
}

function month_name(month: string): string {
	return MONTHS[Number(month) - 1] ?? NO_MONTH
}

// The lamp, its label and the hour on the twelve-hour clock, midnight and noon reading twelve.
function twelve_hour(hour: string): Array<Segment> {
	if (hour === NO_TWO) {
		return [{ text: LAMP, role: 'off' }, { text: NO_TWO, role: 'label' }, { text: ` ${hour}` }]
	}

	const value = Number(hour)
	const shown = String(value % NOON || NOON).padStart(NO_TWO.length, '0')

	return [
		{ text: LAMP, role: 'lamp' },
		{ text: value < NOON ? 'AM' : 'PM', role: 'label' },
		{ text: ` ${shown}` },
	]
}

function chars_of(segments: Array<Segment>): Array<ClockChar> {
	return segments.flatMap(({ text, role }) =>
		Array.from(text, (ch) =>
			role === undefined ? { ch, is_spinning: false } : { ch, is_spinning: false, role },
		),
	)
}

// The readout of `text` in the film's form; with `has_year` false it leaves the year out, for a panel
// with no room for it.
function circuit_chars(text: string, has_year: boolean): Array<ClockChar> {
	const reading = reading_of(text)
	const year = has_year ? ` ${reading.year}` : ''
	const date = `${month_name(reading.month)} ${reading.day}${year} `

	return chars_of([{ text: date }, ...twelve_hour(reading.hour), { text: `:${reading.minute}` }])
}

const run_board_theme_flux_circuit_form = { FULL_WIDTH, circuit_chars }

export { run_board_theme_flux_circuit_form }
export type { ClockChar }
