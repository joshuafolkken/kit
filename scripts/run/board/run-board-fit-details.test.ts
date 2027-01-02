import { describe, expect, it } from 'vitest'
import {
	run_board_fit,
	type DetailPart,
	type FrameParts,
	type NotesPart,
	type PlanLine,
} from './run-board-fit'

// joshuafolkken/kit#4171: the 💻 section's parts give way after the finished and 🔗 waiting rows under
// the notes, its groups kept; then the section whole, before the rows not yet started and the last
// note — once every open section, the notes among them, is down to its last row.

const { fit, whole } = run_board_fit
const HEADER = ['state', 'clock']
const WIDE = 80
const ROW: PlanLine = { text: '  1', row: { stage: 'running', at_ms: 1 } }
const PROCESSES: DetailPart = {
	head: ['', 'P'],
	lines: [
		{ text: '  ▶ run', is_detail: false },
		{ text: '    🧭 supervisor', is_detail: true },
		{ text: '    🧵 lanes', is_detail: true },
		{ text: '  🌐 apps', is_detail: false },
		{ text: '    Chrome', is_detail: true },
	],
}
const NOTES: NotesPart = { head: ['', 'N'], lines: ['  new', '  old'], hidden: 0 }
const WAVE_ROW: PlanLine = { text: '  7', row: { stage: 'pending', at_ms: undefined } }
const PARTS: FrameParts = {
	above: HEADER,
	plan: [{ head: [''], lines: [ROW] }],
	processes: PROCESSES,
	notes: NOTES,
	below: [{ head: ['', 'W'], lines: [WAVE_ROW] }],
	legend: ['', 'legend'],
	footer: [],
}
const GROUPS = ['', 'P', '  ▶ run', '  🌐 apps']
const MORE = `${run_board_fit.ROW_INDENT}more 1`
// The notes down to their last, which every open section is cut to before the processes give way.
const LAST_NOTE = [...NOTES.head, '  new', MORE]
const LEGEND_ROWS = 2
const SESSION = '  🔄      22″  kit-main'
const SESSION_CUT = `${SESSION}  ×1`
const AGENT = '    🔨 producer'

function fitted(rows: number): Array<string> {
	return fit(PARTS, { columns: WIDE, rows })
}

describe('run_board_fit.fit processes', () => {
	it('draws the section between the plan and the notes while the pane holds it', () => {
		const lines = whole(PARTS)

		expect(lines.indexOf('P')).toBeGreaterThan(lines.indexOf('  1'))
		expect(lines.indexOf('P')).toBeLessThan(lines.indexOf('N'))
		expect(fitted(lines.length)).toStrictEqual(lines)
	})

	it('cuts the parts of each group first, keeping the groups and the rows not yet started', () => {
		const lines = fitted(whole(PARTS).length - LEGEND_ROWS - 1)

		expect(lines).toContain('W')
		expect(lines).not.toContain('    Chrome')
		expect(lines).toStrictEqual(expect.arrayContaining(GROUPS))
	})

	it('cuts the section whole next, before the rows not yet started and the last note', () => {
		const kept = [...HEADER, '', '  1', ...LAST_NOTE, '', 'W', '  7']

		expect(fitted(kept.length)).toStrictEqual(kept)
	})

	it('cuts the rows not yet started after the section, before the last note', () => {
		const kept = [...HEADER, '', '  1', MORE, ...LAST_NOTE]

		expect(fitted(kept.length)).toStrictEqual(kept)
	})
})

describe('run_board_fit.fit agents', () => {
	const agents: DetailPart = {
		head: ['', 'A'],
		lines: [
			{ text: SESSION, is_detail: false, cut: SESSION_CUT },
			{ text: AGENT, is_detail: true },
		],
	}
	const parts: FrameParts = { ...PARTS, processes: undefined, agents }

	it('draws each agent, and no count, while the pane holds them', () => {
		const lines = fit(parts, { columns: WIDE, rows: whole(parts).length })

		expect(lines).toStrictEqual(expect.arrayContaining([SESSION, AGENT]))
		expect(lines).not.toContain(SESSION_CUT)
	})

	it('counts a session’s agents on its own line once theirs are cut', () => {
		const lines = fit(parts, { columns: WIDE, rows: whole(parts).length - LEGEND_ROWS - 1 })

		expect(lines).toContain(SESSION_CUT)
		expect(lines).not.toContain(AGENT)
		expect(lines).not.toContain(SESSION)
	})
})
