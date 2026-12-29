import { stripVTControlCharacters } from 'node:util'
import { backlog_triage_adopted } from '#scripts/backlog/backlog-triage-adopted'
import { issue_outcome } from '#scripts/issue/issue-outcome'
import type { IssueComment } from '#scripts/issue/issue-read'
import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'
import { run_board_fit } from '#scripts/run/board/run-board-fit'
import { run_board_layout, type BoardPlan } from '#scripts/run/board/run-board-layout'
import { run_board_link } from '#scripts/run/board/run-board-link'
import { run_board_pause } from '#scripts/run/board/run-board-pause'
import { run_board_pause_fixture } from '#scripts/run/board/run-board-pause-fixture'
import type { ItemStatus } from '#scripts/run/board/run-board-status'
import { describe, expect, it } from 'vitest'
import { run_board_render } from './run-board-render'
import { run_board_render_fixture } from './run-board-render-fixture'

const { BEL, ESC } = run_board_control_characters

const { NOW, STARTED, header, unfinished } = run_board_render_fixture
const ISSUE = 7387
const URL = 'https://github.com/joshuafolkken/kit/issues/7387#issuecomment-6818874860'
const SUMMARY = 'Approval needed: defer impact study'
const DECISION = 'needs-decision'
const WIDTH = 120
// A pane too narrow for the parked row's title, wide enough for its whole reason.
const REASON_FIT = 80
// A pane too narrow for the parked row's whole reason.
const NARROW = 65
// The start of the reason a cut at the row's end keeps.
const SUMMARY_HEAD = 16
const PLAN: BoardPlan = {
	pause_reasons: new Map([[ISSUE, { summary: SUMMARY, url: URL, at_ms: NOW }]]),
	waves: { waves: [], unreached: [] },
	tracked: new Map(),
	labels: new Map(),
	context: {
		repo: 'joshuafolkken/kit',
		titles: new Map([[ISSUE, 'Overlap CI safely']]),
		open_numbers: new Set([ISSUE]),
	},
}

function osc8(text: string, url: string): string {
	return `${ESC}]8;;${url}${BEL}${text}${ESC}]8;;${BEL}`
}

function render_of(
	plan: BoardPlan,
	status: ItemStatus,
	columns: number,
	is_linked: boolean,
): string {
	const layout = run_board_layout.layout_of(plan, new Map([[ISSUE, status]]))
	const link = is_linked ? osc8 : (text: string): string => text
	const links = run_board_link.links_of(PLAN.context.repo, link)
	const lines = run_board_render.render({
		header: header({ layout, ...links }),
		notes: [],
		size: { columns, rows: WIDTH },
	})

	return lines.find((line) => stripVTControlCharacters(line).includes(String(ISSUE))) ?? ''
}

function line_of(status: ItemStatus, columns = WIDTH, is_linked = true): string {
	return render_of(PLAN, status, columns, is_linked)
}

describe('run_board_render pause reasons', () => {
	it('fits then links the visible pause reason on a wide pane', () => {
		const status: ItemStatus = { state: 'parked', started_ms: STARTED }
		const linked = line_of(status)
		const plain = line_of(status, WIDTH, false)
		const visible = stripVTControlCharacters(linked)
		// The reason before the `🎯 —` a parked row ends on (joshuafolkken/kit#7920).
		const tail = unfinished(visible).split('  ').at(-1)?.trim() ?? ''

		expect(linked).toContain(osc8(tail, URL))
		expect(visible).toBe(stripVTControlCharacters(plain))
		expect(run_board_fit.width_of(visible)).toBeLessThanOrEqual(WIDTH)
		expect(plain).not.toContain(URL)
		expect(visible.split('\n')).toHaveLength(1)
	})

	// joshuafolkken/kit#7849: a parked row cuts its title and keeps its whole reason.
	it('keeps and links the whole pause reason on a narrower pane, cutting the title', () => {
		const status: ItemStatus = { state: 'parked', started_ms: STARTED }
		const linked = line_of(status, REASON_FIT)
		const visible = stripVTControlCharacters(linked)

		expect(linked).toContain(osc8(SUMMARY, URL))
		expect(visible).toBe(stripVTControlCharacters(line_of(status, REASON_FIT, false)))
		expect(visible).not.toContain('Overlap')
		expect(run_board_fit.width_of(visible)).toBeLessThanOrEqual(REASON_FIT)
	})

	it('keeps decision classification while showing the linked short reason', () => {
		expect(line_of({ state: 'parked', reason: DECISION })).toContain(osc8(SUMMARY, URL))
		expect(stripVTControlCharacters(line_of({ state: 'parked', reason: DECISION }))).toContain('🙋')
	})

	it('clears old evidence on resume and on a new attempt', () => {
		expect(line_of({ state: 'running' })).not.toContain(SUMMARY)
		const next: ItemStatus = { state: 'parked', reason: DECISION, launched_ms: NOW + 1 }

		expect(line_of(next)).not.toContain(URL)
		expect(line_of(next)).toContain(run_board_pause.FALLBACK)
	})
})

// joshuafolkken/kit#8990: past a title cut to nothing, the row is cut at its end, never wrapped.
describe('run_board_render pause reasons on a pane too narrow for the whole reason', () => {
	it('cuts a parked row at its end', () => {
		const status: ItemStatus = { state: 'parked', started_ms: STARTED }
		const visible = stripVTControlCharacters(line_of(status, NARROW))

		expect(run_board_fit.width_of(visible)).toBeLessThanOrEqual(NARROW)
		expect(visible).toContain(`${String(ISSUE)}        ${SUMMARY.slice(0, SUMMARY_HEAD)}`)
		expect(visible).toMatch(/…$/u)
	})
})

const ADOPT_URL = 'https://github.com/joshuafolkken/kit/issues/7780#issuecomment-2'
const LAUNCHED = Date.parse('2026-11-17T13:58:06Z')

const ADOPTED = backlog_triage_adopted.text_of({ issue: '7780', option: 2, reason: 'k', done: '' })
const STOP = {
	author: 'owner',
	body: run_board_pause_fixture.parked.body,
	html_url: run_board_pause_fixture.parked.url,
	created_at: '2026-11-17T13:55:07Z',
	is_trusted: true,
}

function adopt_of(body: string, created_at = '2026-11-17T13:56:58Z'): IssueComment {
	return { author: 'owner', body, html_url: ADOPT_URL, created_at, is_trusted: true }
}

function relaunch_line(comments: ReadonlyArray<IssueComment>, launched_ms = LAUNCHED): string {
	const record = run_board_pause.from_comments(comments)
	const plan = { ...PLAN, pause_reasons: new Map([[ISSUE, record]]) }

	return render_of(plan, { state: 'parked', launched_ms }, WIDTH, true)
}

describe('run_board_render relaunch after an adopt', () => {
	// joshuafolkken/kit#7780's order: the stop, then the adopt, then the relaunch.
	it('shows the adopted option relaunching, linked to the adopt comment', () => {
		const line = relaunch_line([STOP, adopt_of(ADOPTED)])

		expect(line).toContain(osc8('adopted option 2 · relaunching', ADOPT_URL))
		expect(line).not.toContain(run_board_pause.FALLBACK)
	})

	it('keeps the fallback when no option was adopted after the stop', () => {
		expect(relaunch_line([STOP, adopt_of('a later note')])).toContain(run_board_pause.FALLBACK)
	})

	it('keeps the fallback for an adopt before the latest stop', () => {
		const line = relaunch_line([adopt_of(ADOPTED, '2026-11-17T13:50:00Z'), STOP])

		expect(line).toContain(run_board_pause.FALLBACK)
	})

	it('keeps the fallback for an adopt after the launch', () => {
		const launched_ms = Date.parse('2026-11-17T13:56:00Z')

		expect(relaunch_line([STOP, adopt_of(ADOPTED)], launched_ms)).toContain(
			run_board_pause.FALLBACK,
		)
	})
})

const REAL_CASES = [
	{
		...run_board_pause_fixture.parked,
		summary: 'Approve landing-test scope or keep paused',
		reason: undefined,
	},
	{
		...run_board_pause_fixture.decision,
		summary: 'Inspect stale cut and lane before resuming',
		reason: DECISION,
	},
]

describe('run_board_render real stops without markers', () => {
	it.each(REAL_CASES)('renders the current action with its raw evidence: $summary', (fixture) => {
		const stop = {
			author: 'owner',
			body: fixture.body,
			html_url: fixture.url,
			created_at: fixture.createdAt,
			is_trusted: true,
		}
		const recorded = {
			...stop,
			body: issue_outcome.body_of({
				body: '停止説明の補完',
				summary: fixture.summary,
				url: fixture.url,
			}),
		}
		const record = run_board_pause.from_comments([stop, recorded])
		const plan = { ...PLAN, pause_reasons: new Map([[ISSUE, record]]) }
		const status: ItemStatus = { state: 'parked', reason: fixture.reason }
		const linked = render_of(plan, status, WIDTH, true)

		expect(linked).toContain(osc8(fixture.summary, fixture.url))
		expect(stripVTControlCharacters(linked)).toBe(render_of(plan, status, WIDTH, false))
		expect(linked).not.toContain('defer impact study')
		expect(linked).not.toContain('Size approval')
	})
})
