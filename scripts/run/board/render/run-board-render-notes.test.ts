import { stripVTControlCharacters } from 'node:util'
import { run_board_fit } from '#scripts/run/board/run-board-fit'
import { run_board_labels } from '#scripts/run/board/run-board-labels'
import type { BoardRow } from '#scripts/run/board/run-board-layout'
import { run_board_notes, type BoardNote } from '#scripts/run/board/run-board-notes'
import { describe, expect, it } from 'vitest'
import { run_board_render } from './run-board-render'
import { run_board_render_fixture } from './run-board-render-fixture'
import { run_board_render_section } from './run-board-render-section'
import { run_board_render_title } from './run-board-render-title'

// joshuafolkken/kit#3430: what the board says below its plan — the findings, the resume command and a
// board with no run.

const { clock_of, minute_of } = run_board_labels
const { EMPTY_LAYOUT, MINUTE, NOW, WORDS, header, lines_of, note, rule } = run_board_render_fixture
const { ROW_INDENT } = run_board_render_section
const { ELLIPSIS } = run_board_render_title
const CROSS_REPO = 'other/repo#12'

describe('run_board_render findings and no run', () => {
	it('shows the newest findings and how many more there are', () => {
		const notes = Array.from({ length: run_board_render.NOTE_LIMIT + 2 }, (_, index) =>
			note(NOW - index * MINUTE, `observation ${String(index)}`),
		)
		const filed: BoardNote = {
			kind: 'filed',
			at_ms: NOW,
			issue: '3438',
			text: 'Count seats',
			found_during: '3415',
		}
		const lines = lines_of(header({ layout: undefined }), [filed, ...notes])

		expect(lines).toContain(
			`${ROW_INDENT}🆕 ${minute_of(NOW)} 3438 filed  Count seats (found during 3415)`,
		)
		expect(lines).toContain(`${ROW_INDENT}💬 ${minute_of(NOW)} 3415 note  observation 0`)
		expect(lines.at(-1)).toBe(`${ROW_INDENT}💬 3 more`)
	})

	it('says there is no run when none has started', () => {
		expect(run_board_render.render_no_run(NOW)).toStrictEqual([
			`■ josh-board  no run  ${clock_of(NOW)}`,
		])
	})
})

const filed: BoardNote = {
	kind: 'filed',
	at_ms: NOW,
	issue: '3473',
	text: 'Lead',
}
const park: BoardNote = { ...filed, kind: 'park' }
const NOTES_HEADING = '📌 findings'
const NOTES_RULE = rule(`${NOTES_HEADING} 3`)

// joshuafolkken/kit#3478: the findings are named by icons the legend names, and by words where none is drawn.
describe('run_board_render.render findings icons', () => {
	it('draws the findings rule as 📌 findings and every row led by its icon with no kind word', () => {
		const lines = lines_of(header(), [filed, park, note(NOW, 'seen')])
		const board = lines
			.slice(0, -1)
			.filter((line) => line !== NOTES_RULE)
			.join('\n')

		expect(lines).toContain(NOTES_RULE)
		expect(lines).toContain(`${ROW_INDENT}🆕 ${minute_of(NOW)} 3473  Lead`)
		expect(lines).toContain(`${ROW_INDENT}💤 ${minute_of(NOW)} 3473  Lead`)
		expect(lines).toContain(`${ROW_INDENT}💬 ${minute_of(NOW)} 3415  seen`)

		for (const word of [WORDS.notes, 'filed', 'park', ' note ']) {
			expect(board).not.toContain(word)
		}
	})

	// joshuafolkken/kit#4173: 📌 is named by its own rule, never by the legend.
	it('names the findings icons in the legend only while a finding is on screen, and never 📌', () => {
		expect(lines_of(header(), [filed]).at(-1)).toBe('🆕 filed')
		expect(lines_of(header()).join('\n')).not.toContain('📌')
	})

	it('draws a chat’s findings as a screen’s, under 📌 and named by the legend', () => {
		const lines = lines_of(header({ form: 'chat' }), [filed])

		expect(lines).toStrictEqual(lines_of(header(), [filed]))
		expect(lines).toContain(rule(`${NOTES_HEADING} 1`))
	})

	it('keeps the heading and the kind words where no legend is drawn, before a plan is read', () => {
		const lines = lines_of(header({ layout: undefined }), [filed])

		expect(lines).toContain(rule(`${WORDS.notes} 1`))
		expect(lines.at(-1)).toBe(`${ROW_INDENT}🆕 ${minute_of(NOW)} 3473 filed  Lead`)
	})
})

// joshuafolkken/kit#3489: the legend names only the kinds the findings section draws.
describe('run_board_render.render findings legend', () => {
	it('names 💤 and 💬 only while a drawn finding leads with them', () => {
		const every = lines_of(header(), [filed, park, note(NOW, 'seen')]).at(-1)

		expect(every).toBe('🆕 filed  💤 parked  💬 note')
		expect(lines_of(header(), [note(NOW, 'seen')]).at(-1)).toBe('💬 note')
	})

	it('does not name 💤 again where a parked row already names it', () => {
		const parked: BoardRow = {
			number: 7,
			title: 'Seven',
			kind: undefined,
			state: 'parked',
			status: undefined,
			waits: [],
		}
		const layout = { ...EMPTY_LAYOUT, active: [parked] }

		expect(lines_of(header({ layout }), [park]).slice(-2)).toStrictEqual([
			'',
			'⏰ elapsed  🎯 estimated finish  💤 parked',
		])
	})

	it('does not name a kind whose findings are past the limit and not drawn', () => {
		const shown = Array.from({ length: run_board_render.NOTE_LIMIT }, () => filed)
		const legend = lines_of(header(), [...shown, note(NOW, 'hidden')]).at(-1)

		expect(legend).toBe('🆕 filed')
	})
})

// joshuafolkken/kit#3494: a filed Issue's line leads with its kind in place of 🆕, and the legend
// names only the kinds drawn.
describe('run_board_render.render filed kinds', () => {
	const bug: BoardNote = { ...filed, filed_kind: 'bug' }
	const enhancement: BoardNote = { ...filed, filed_kind: 'enhancement' }
	const breaking: BoardNote = { ...filed, filed_kind: 'breaking-change' }

	it('leads each filed line with its kind’s icon, and an unclassified one with 🆕', () => {
		const lines = lines_of(header(), [breaking, bug, enhancement, filed])

		for (const icon of ['🧨', '🐛', '✨', '🆕']) {
			expect(lines).toContain(`${ROW_INDENT}${icon} ${minute_of(NOW)} 3473  Lead`)
		}
	})

	// joshuafolkken/kit#3577: in the release notes' order, by the words the rows' legend names them with.
	it('names only the kinds drawn, in the legend’s order', () => {
		const every = lines_of(header(), [filed, enhancement, bug, breaking]).at(-1)

		expect(every).toBe('🧨 breaking  ✨ feature  🐛 fix  🆕 filed')
		expect(lines_of(header(), [bug, enhancement]).at(-1)).toBe('✨ feature  🐛 fix')
	})
})

// joshuafolkken/kit#3577: a kind the rows' legend names is not named again among the findings.
describe('run_board_render.render filed kinds beside row kinds', () => {
	const bug: BoardNote = { ...filed, filed_kind: 'bug' }
	const enhancement: BoardNote = { ...filed, filed_kind: 'enhancement' }

	it('does not name a kind again where a row already names it', () => {
		const row: BoardRow = {
			number: 7,
			title: 'Seven',
			kind: 'bug',
			state: 'waiting',
			status: undefined,
			waits: [],
		}
		const layout = { ...EMPTY_LAYOUT, active: [row] }

		expect(lines_of(header({ layout }), [bug, enhancement]).at(-1)).toBe(
			'⏰ elapsed  🐛 fix  ✨ feature',
		)
	})

	it('keeps the kind word filed where no legend is drawn', () => {
		expect(lines_of(header({ layout: undefined }), [bug]).at(-1)).toBe(
			`${ROW_INDENT}🐛 ${minute_of(NOW)} 3473 filed  Lead`,
		)
	})
})

function bracketed(reference: string): string {
	return `[${reference}]`
}

// joshuafolkken/kit#3520: a finding's numbers open their GitHub issue, as the plan's rows do.
describe('run_board_render.render findings links', () => {
	const found: BoardNote = { ...filed, issue: CROSS_REPO, found_during: '3415' }

	it('links the finding’s issue and the issue it was found during', () => {
		const lines = lines_of(header({ link: bracketed }), [found, note(NOW, 'seen')])

		expect(lines).toContain(
			`${ROW_INDENT}🆕 ${minute_of(NOW)} [other/repo#12]  Lead (found during [3415])`,
		)
		// The number is right-aligned in the section's widest, its blanks before the link
		// (joshuafolkken/kit#8257, joshuafolkken/kit#10001).
		const pad = ' '.repeat(CROSS_REPO.length - '3415'.length)

		expect(lines).toContain(`${ROW_INDENT}💬 ${minute_of(NOW)} ${pad}[3415]  seen`)
	})

	// joshuafolkken/kit#10001: a note with no issue keeps the column's blanks, outside any link.
	it('draws a note with no issue as blanks of the column’s width', () => {
		const bare: BoardNote = { ...note(NOW, 'bare'), issue: undefined }
		const lines = lines_of(header({ link: bracketed }), [found, bare])

		expect(lines).toContain(
			`${ROW_INDENT}💬 ${minute_of(NOW)} ${' '.repeat(CROSS_REPO.length)}  bare`,
		)
	})

	it('draws the numbers unchanged where the terminal gets no link', () => {
		expect(lines_of(header(), [found])).toContain(
			`${ROW_INDENT}🆕 ${minute_of(NOW)} other/repo#12  Lead (found during 3415)`,
		)
	})
})

// joshuafolkken/kit#3531: a bare park's line names the parked issue by the board's title.
describe('run_board_render.render park titles', () => {
	it('draws a bare park with the title the board holds for it', () => {
		const events = [{ pos: 1, at: new Date(NOW).toISOString(), kind: 'park', text: '#3526 parked' }]
		const notes = run_board_notes.notes_of(events, new Map([[3526, 'Lead the lanes']]))

		expect(lines_of(header(), notes)).toContain(
			`${ROW_INDENT}💤 ${minute_of(NOW)} 3526  Lead the lanes`,
		)
	})
})

describe('run_board_render.render findings with no legend', () => {
	it('keeps the heading and the kind words on a screen with no plan read yet, which draws no legend', () => {
		const lines = lines_of(header({ layout: undefined }), [filed])

		expect(lines).toContain(rule(`${WORDS.notes} 1`))
		expect(lines.at(-1)).toBe(`${ROW_INDENT}🆕 ${minute_of(NOW)} 3473 filed  Lead`)
	})
})

const PANE_ROWS = 200
const NARROW = 40
const WIDE = 200

function pane_lines(
	notes: ReadonlyArray<BoardNote>,
	columns: number,
	link = bracketed,
): Array<string> {
	return run_board_render
		.render({ header: header({ link }), notes, size: { rows: PANE_ROWS, columns } })
		.map((line) => stripVTControlCharacters(line))
}

function finding_of(lines: ReadonlyArray<string>): string {
	return lines.find((line) => line.startsWith(`${ROW_INDENT}💬`)) ?? ''
}

// joshuafolkken/kit#4384: a finding stays on one line, cut to the pane's width, its icon in the plan
// rows' icon column.
describe('run_board_render.render findings within the pane', () => {
	it('cuts a finding wider than the pane to an ellipsis at the pane’s edge', () => {
		const long = note(NOW, 'x'.repeat(WIDE))
		const line = finding_of(pane_lines([long], NARROW))

		expect(run_board_fit.width_of(line)).toBe(NARROW)
		expect(line.endsWith(ELLIPSIS)).toBe(true)
	})

	it('draws a finding that fits the pane whole', () => {
		expect(pane_lines([note(NOW, 'seen')], WIDE)).toContain(
			`${ROW_INDENT}💬 ${minute_of(NOW)} [3415]  seen`,
		)
	})

	it('cuts wide characters and emoji by the columns they take', () => {
		const text = `🧪${'あ'.repeat(WIDE)}`
		const line = finding_of(pane_lines([note(NOW, text)], NARROW + 1))

		expect(run_board_fit.width_of(line)).toBeLessThanOrEqual(NARROW + 1)
		expect(line).toMatch(/あ…$/u)
	})

	it('cuts nothing where the pane’s width is not known', () => {
		const text = 'x'.repeat(WIDE)

		expect(lines_of(header(), [note(NOW, text)])).toContain(
			`${ROW_INDENT}💬 ${minute_of(NOW)} 3415  ${text}`,
		)
	})

	it('leaves a cut line’s found-during reference unlinked', () => {
		const found: BoardNote = { ...note(NOW, 'x'.repeat(NARROW)), found_during: '3415' }
		const line = finding_of(pane_lines([found], NARROW + NARROW))

		expect(line).toContain('[3415]')
		expect(line.endsWith(ELLIPSIS)).toBe(true)
		expect(line).not.toContain('during [')
	})
})

function text_column(lines: ReadonlyArray<string>, text: string): number {
	const line = lines.find((drawn) => drawn.endsWith(text)) ?? ''

	return run_board_fit.width_of(line.slice(0, line.indexOf(text)))
}

// joshuafolkken/kit#8257: a finding with no Issue blanks the number column, so every text starts in
// one column, and the findings past the limit are counted as the rows' sections count theirs.
describe('run_board_render.render findings columns', () => {
	it('starts a finding with no Issue’s text where a numbered finding’s starts', () => {
		const bare: BoardNote = { ...note(NOW, 'bare'), issue: undefined }
		const lines = lines_of(header(), [note(NOW, 'seen'), bare])

		expect(text_column(lines, 'bare')).toBe(text_column(lines, 'seen'))
	})

	it('counts the findings past the limit as 💬 N more, at the rows’ indent', () => {
		const hidden = 15
		const notes = Array.from({ length: run_board_render.NOTE_LIMIT + hidden }, (_, index) =>
			note(NOW - index * MINUTE, `observation ${String(index)}`),
		)

		expect(lines_of(header(), notes)).toContain(`${ROW_INDENT}💬 ${String(hidden)} more`)
	})

	it('pads the number column to the drawn findings’ widest, never a hidden one’s', () => {
		const drawn = Array.from({ length: run_board_render.NOTE_LIMIT }, (_, index) =>
			note(NOW - index * MINUTE, `observation ${String(index)}`),
		)
		const hidden: BoardNote = { ...note(NOW - MINUTE * MINUTE, 'old'), issue: CROSS_REPO }
		const lines = lines_of(header(), [...drawn, hidden])

		expect(lines).toContain(`${ROW_INDENT}💬 ${minute_of(NOW)} 3415  observation 0`)
	})
})

// joshuafolkken/kit#3437: a stopped run names the command that resumes its session, under the header.
describe('run_board_render.render resume', () => {
	it('draws the resume command only when the run stopped with a session', () => {
		const board = header({ layout: undefined, ended_ms: NOW })

		expect(lines_of(board).join('\n')).not.toContain('claude --resume')
		expect(run_board_render.render({ header: board, notes: [], resume: 'abc' })).toContain(
			'🙋 stopped — resume with  claude --resume abc',
		)
	})
})
