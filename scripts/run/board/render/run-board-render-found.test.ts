import { stripVTControlCharacters } from 'node:util'
import { run_board_fit } from '#scripts/run/board/run-board-fit'
import type { Found } from '#scripts/run/board/run-board-found'
import type { BoardHeader } from '#scripts/run/board/run-board-header'
import type { BoardRow } from '#scripts/run/board/run-board-layout'
import { run_board_link } from '#scripts/run/board/run-board-link'
import type { ItemStatus } from '#scripts/run/board/run-board-status'
import { run_event_overrun, type OverrunNote } from '#scripts/run/event/run-event-overrun'
import { describe, expect, it } from 'vitest'
import { run_board_render } from './run-board-render'
import { run_board_render_fixture } from './run-board-render-fixture'

// joshuafolkken/kit#4772, joshuafolkken/kit#4818: a merged row ends on its lane's net minutes and what
// its overrun investigation came to — the numbers of the Issues filed during its child among it, the
// spinner (🔍 where none turns) while the investigation runs. joshuafolkken/kit#4880: the child's own
// filings come before the investigation, the investigation's after it, each group two spaces apart.

const { EMPTY_LAYOUT, MINUTE, NOW, STARTED, header, lines_of } = run_board_render_fixture
const DONE = 4711
const SPINNER = '⠋'
const STILL = '🔍'
const FILED = ['4768', '4769', '4770']
const MINUTES = 52
const RECURRED = 'recurred #4790'
const REPO = 'joshuafolkken/kit'
const CI_WAIT = 'none: CI wait'
const NARROW = 100
const SQUEEZED = 87
const PANE_ROWS = 60
const WITHIN: OverrunNote = { kind: 'within', issue: DONE, minutes: 18 }
const STARTED_NOTE: OverrunNote = {
	kind: 'started',
	issue: DONE,
	minutes: MINUTES,
	pid: 1,
	start: undefined,
	longest: undefined,
}

function row_of(status: ItemStatus): BoardRow {
	return {
		number: DONE,
		title: `Issue ${String(DONE)}`,
		kind: undefined,
		state: status.state,
		status,
		waits: [],
		reason: undefined,
	}
}

const MERGED: ItemStatus = { state: 'merged', started_ms: STARTED, ended_ms: NOW - MINUTE }

function found_of(overrun: OverrunNote | undefined, extra: Partial<Found> = {}): Found {
	const minutes = overrun !== undefined && 'minutes' in overrun ? overrun.minutes : undefined

	return {
		filed: [],
		overrun_filed: [],
		minutes,
		overrun,
		longest: undefined,
		is_investigating: false,
		...extra,
	}
}

function ended(result: string): Found {
	return found_of({ kind: 'ended', issue: DONE, result }, { minutes: MINUTES })
}

function board(
	found: Found | undefined,
	{ extra = {}, status = MERGED }: { extra?: Partial<BoardHeader>; status?: ItemStatus } = {},
): BoardHeader {
	return header({
		layout: { ...EMPTY_LAYOUT, active: [row_of(status)] },
		found: new Map(found === undefined ? [] : [[DONE, found]]),
		is_investigation_on: true,
		...extra,
	})
}

function row_line(board_header: BoardHeader): string {
	return lines_of(board_header).find((line) => line.includes(String(DONE))) ?? ''
}

function done_line(found: Found | undefined, extra: Partial<BoardHeader> = {}): string {
	return row_line(board(found, { extra }))
}

describe('run_board_render — a merged row’s net minutes', () => {
	it('ends on the minutes alone at or under the threshold', () => {
		expect(done_line(found_of(WITHIN))).toMatch(/\S \s*18′$/u)
	})

	it('says `?′  ⏭` and why the investigation was skipped', () => {
		const skipped = found_of({ kind: 'skipped', issue: DONE, reason: 'ledger split' })

		expect(done_line(skipped)).toMatch(/ {2}\?′ {2}⏭ ledger split$/u)
	})

	it('says `?′  ⏭ no record` where its merge left no note', () => {
		expect(done_line(undefined)).toMatch(/ {2}\?′ {2}⏭ no record$/u)
	})

	it('draws none on a board that read no stream', () => {
		expect(done_line(undefined, { found: undefined })).toMatch(/Issue 4711\s+\S+$/u)
	})
})

// joshuafolkken/kit#5132: #5106's row drew `?′  5109, 5113  ⏭ disabled (…)` with the switch off.
// joshuafolkken/kit#5194: #5167's row still drew `12′58″   13′` and #4801's `?′  ⏭ no record`.
describe('run_board_render — a merged row while the investigation switch is off', () => {
	const OFF = { is_investigation_on: false }
	const DISABLED = found_of(
		{ kind: 'skipped', issue: DONE, reason: run_event_overrun.DISABLED_REASON },
		{ filed: ['5109', '5113'] },
	)

	it('ends on its time alone at or under the threshold', () => {
		expect(done_line(found_of(WITHIN), OFF)).toMatch(/″$/u)
	})

	it('ends on its time alone where its merge left no note', () => {
		expect(done_line(undefined, OFF)).toMatch(/″$/u)
	})

	it('ends on the filings alone for a lane skipped for the switch', () => {
		expect(done_line(DISABLED, OFF)).toMatch(/″ +5109, 5113$/u)
	})

	it('ends on the filings alone for any other skip', () => {
		const skipped = found_of(
			{ kind: 'skipped', issue: DONE, reason: 'no ledger' },
			{ filed: FILED },
		)

		expect(done_line(skipped, OFF)).toMatch(/″ +4768, 4769, 4770$/u)
	})

	it('ends on every filing and no 🔍 for a started investigation', () => {
		const started = found_of(STARTED_NOTE, { filed: ['4768'], overrun_filed: ['4769'] })
		const lines = lines_of(board(started, { extra: OFF }))

		expect(lines.find((line) => line.includes(String(DONE)))).toMatch(/″ +4768, 4769$/u)
		expect(lines.join('\n')).not.toContain(STILL)
	})

	it('still says `?′` and the skip while the switch is on', () => {
		const line = done_line(DISABLED)

		expect(line).toMatch(/\?′ {2}5109, 5113 {2}⏭ disabled \(JOSH_LANE_INVESTIGATION is not on\)$/u)
	})
})

// joshuafolkken/kit#4880: the case #4834's row drew as `47′ 🔍 4847, 4856`.
describe('run_board_render — a merged row’s filings by origin', () => {
	const MIXED = { ...ended(run_event_overrun.FILED_RESULT), minutes: 47 }

	it('draws the child’s own filings before 🔍 and the investigation’s after it', () => {
		const line = done_line({ ...MIXED, filed: ['4847'], overrun_filed: ['4856'] })

		expect(line).toMatch(/47′ {2}4847 {2}🔍 4856$/u)
	})

	it('draws the investigation’s filings alone after 🔍', () => {
		expect(done_line({ ...MIXED, overrun_filed: ['4856'] })).toMatch(/47′ {2}🔍 4856$/u)
	})
})

// joshuafolkken/kit#4858: causes folded into an open issue file none, so the result names it.
describe('run_board_render — a merged row’s folded causes', () => {
	it('says `↪N` for each issue folded into, after the child’s own filings', () => {
		const folded = run_event_overrun.folded_result([4801, 4802])
		const line = done_line({ ...ended(folded), filed: ['4768'] })

		expect(line).toMatch(/52′ {2}4768 {2}🔍 ↪4801, ↪4802$/u)
		expect(line).not.toContain('#4801')
	})
})

// joshuafolkken/kit#4956: a terminal that picks up `↻#4790` as one word opens a workspace search, so
// the number alone is the link.
function markdown(text: string, url: string): string {
	return `[${text}](${url})`
}

describe('run_board_render — a merged row’s recurrence', () => {
	it('says `∅ ↻N`, the number through the header’s link and the mark outside it', () => {
		const link = run_board_link.linker(REPO, markdown)

		expect(done_line(ended(RECURRED), { link })).toMatch(
			/52′ {2}🔍 ∅ ↻\[4790\]\(https:\/\/github\.com\/joshuafolkken\/kit\/issues\/4790\)$/u,
		)
	})

	it('keeps the plain number where the repository is unread', () => {
		const link = run_board_link.linker(undefined, markdown)

		expect(done_line(ended(RECURRED), { link })).toMatch(/52′ {2}🔍 ∅ ↻4790$/u)
	})
})

describe('run_board_render — a merged row’s finished investigation', () => {
	// joshuafolkken/kit#4995: the lane's longest stage, kept from the start note, before its filings.
	it('names the longest stage between 🔍 and the numbers it filed', () => {
		const longest = { name: 'implement', minutes: 51 }
		const found = { ...ended(run_event_overrun.FILED_RESULT), overrun_filed: FILED, longest }

		expect(done_line(found)).toMatch(/52′ {2}🔍 implement 51′ · 4768, 4769, 4770$/u)
	})

	it('ends on 🔍 and the numbers it filed, with no `#`', () => {
		const line = done_line({ ...ended(run_event_overrun.FILED_RESULT), overrun_filed: FILED })

		expect(line).toMatch(/52′ {2}🔍 4768, 4769, 4770$/u)
		expect(line).not.toContain('#4768')
	})

	it('says `∅` and the reason none was filed', () => {
		expect(done_line(ended(CI_WAIT))).toMatch(/52′ {2}🔍 ∅ CI wait$/u)
	})

	it('cuts a long reason', () => {
		expect(done_line(ended('none: waited on a slow CI run'))).toMatch(
			/52′ {2}🔍 ∅ waited on a slo…$/u,
		)
	})

	it('says 💥 for a launch that failed', () => {
		const failed = found_of({ kind: 'failed', issue: DONE, minutes: MINUTES })

		expect(done_line(failed)).toMatch(/52′ {2}🔍 💥$/u)
	})

	it('says 💥 for a session gone without its end note', () => {
		expect(done_line(found_of(STARTED_NOTE))).toMatch(/52′ {2}🔍 💥$/u)
	})
})

// joshuafolkken/kit#4929: a result written while causes were keyed by mechanism shows its reason, not
// a mechanism's minutes.
describe('run_board_render — a merged row’s keyed result from before #4929', () => {
	it('says `∅` and the reason, not the largest mechanism', () => {
		const line = done_line(ended('none: all small — test:pinned 7.2 min: restarted'))

		expect(line).toMatch(/52′ {2}🔍 ∅ all small — tes…$/u)
		expect(line).not.toContain('7′')
	})
})

describe('run_board_render — a merged row’s spinner', () => {
	it('stands still on 🔍 for a session whose start token was never read', () => {
		const unknown = found_of(STARTED_NOTE, { is_investigating: undefined })

		expect(done_line(unknown, { spinner: SPINNER })).toMatch(/52′ {2}🔍$/u)
	})

	it('turns no spinner once it ended', () => {
		const line = done_line(
			{ ...ended(run_event_overrun.FILED_RESULT), overrun_filed: FILED },
			{ spinner: SPINNER },
		)

		expect(line).toMatch(/52′ {2}🔍 4768, 4769, 4770$/u)
	})
})

// joshuafolkken/kit#4818, joshuafolkken/kit#4922: the row stays one line, its end cut rather than its
// title, so its time stays in the time column.
describe('run_board_render — a merged row’s width', () => {
	it('cuts the end so the row fits a narrow pane', () => {
		const found = { ...ended(CI_WAIT), filed: FILED }
		const size = { rows: PANE_ROWS, columns: NARROW }
		const line = run_board_render
			.render({ header: board(found), notes: [], size })
			.map((drawn) => stripVTControlCharacters(drawn))
			.find((drawn) => drawn.includes(String(DONE)))

		expect(run_board_fit.width_of(line ?? '')).toBeLessThanOrEqual(NARROW)
		expect(line).toMatch(/Issue 4711\s+\S+\s+52′ {2}4\d*…$/u)
	})

	it('cuts the title instead where the pane leaves the end no room', () => {
		const found = { ...ended(CI_WAIT), filed: FILED }
		const size = { rows: PANE_ROWS, columns: SQUEEZED }
		const line = run_board_render
			.render({ header: board(found), notes: [], size })
			.map((drawn) => stripVTControlCharacters(drawn))
			.find((drawn) => drawn.includes(String(DONE)))

		expect(run_board_fit.width_of(line ?? '')).toBeLessThanOrEqual(SQUEEZED)
		expect(line).toMatch(/…\s.*52′ {2}4768, 4769, 4770 {2}🔍 ∅ CI wait$/u)
	})
})

// joshuafolkken/kit#4880: the child's own filings come before whatever the investigation came to.
describe('run_board_render — a merged row’s own filings before its outcome', () => {
	it('keeps them before ⏭', () => {
		const skipped = found_of(
			{ kind: 'skipped', issue: DONE, reason: 'no ledger' },
			{ filed: FILED },
		)

		expect(done_line(skipped)).toMatch(/\?′ {2}4768, 4769, 4770 {2}⏭ no ledger$/u)
	})

	it('keeps them before ⏭ no record', () => {
		expect(done_line(found_of(undefined, { filed: FILED }))).toMatch(
			/\?′ {2}4768, 4769, 4770 {2}⏭ no record$/u,
		)
	})

	it('keeps them before 💥', () => {
		const failed = found_of({ kind: 'failed', issue: DONE, minutes: MINUTES }, { filed: FILED })

		expect(done_line(failed)).toMatch(/52′ {2}4768, 4769, 4770 {2}🔍 💥$/u)
	})

	it('says the recurrence after them', () => {
		const line = done_line({ ...ended(RECURRED), filed: FILED })

		expect(line).toMatch(/52′ {2}4768, 4769, 4770 {2}🔍 ∅ ↻4790$/u)
	})
})

describe('run_board_render — a done row’s filings', () => {
	it('draws each number through the header’s link', () => {
		const line = done_line(found_of(WITHIN, { filed: FILED }), {
			link: (reference) => `<${reference}>`,
		})

		expect(line).toMatch(/18′ {2}<4768>, <4769>, <4770>$/u)
	})

	// joshuafolkken/kit#7095 (ac-932de729): a ⏩ already-done row counts what it found as 🏁 done does.
	it.each(['done', 'already_done'] as const)('draws only them on a %s row', (state) => {
		const status: ItemStatus = { ...MERGED, state }
		const line = row_line(board(found_of(undefined, { filed: FILED }), { status }))

		expect(line).toMatch(/″ +4768, 4769, 4770$/u)
		expect(line).not.toContain('′ ')
	})

	it('draws every filing as one list on a 🏁 done row, whatever its origin', () => {
		const status: ItemStatus = { ...MERGED, state: 'done' }
		const found = found_of(undefined, { filed: ['4768'], overrun_filed: ['4769', '4770'] })
		const line = row_line(board(found, { status }))

		expect(line).toMatch(/″ +4768, 4769, 4770$/u)
		expect(line).not.toContain(STILL)
	})

	it('draws none on a row still running', () => {
		const status: ItemStatus = { state: 'running', started_ms: STARTED }
		const running = found_of(STARTED_NOTE, { filed: FILED, is_investigating: true })
		const line = row_line(board(running, { status }))

		expect(line).not.toContain('4768')
		expect(line).not.toContain(STILL)
	})
})

describe('run_board_render — a merged row’s running investigation', () => {
	const running = found_of(STARTED_NOTE, { filed: FILED, is_investigating: true })

	it('ends on the numbers and the spinner where one turns', () => {
		expect(done_line(running, { spinner: SPINNER })).toMatch(/52′ {2}4768, 4769, 4770 {2}⠋$/u)
	})

	it('ends on 🔍 where no spinner turns, and the legend names it', () => {
		const lines = lines_of(board(found_of(STARTED_NOTE, { is_investigating: true })))

		expect(lines.find((line) => line.includes(String(DONE)))).toMatch(/52′ {2}🔍$/u)
		expect(lines.join('\n')).toContain(`${STILL} overrun investigation`)
	})
})
