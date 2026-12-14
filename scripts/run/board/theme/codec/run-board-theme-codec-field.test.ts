import { run_board_theme_host_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-fixture'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	Grid,
	ThemeLayout,
	ThemeTimeline,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { describe, expect, it } from 'vitest'
import { run_board_theme_codec_context } from './run-board-theme-codec-context'
import { run_board_theme_codec_field } from './run-board-theme-codec-field'

// joshuafolkken/kit#8917: the METAL GEAR theme's field display, which ROW takes the area with.

const { contact_screen } = run_board_theme_codec_field
const { HOST } = run_board_theme_host_fixture
const { row_of } = run_board_theme_host_grid
const { state_of } = run_board_theme_host_state
const ROW: ThemeTimeline = {
	notice: [],
	progress: [],
	row: [{ start: 0, text: HOST.layout.row_text }],
}

function screen_at(tick: number, extra: Partial<ThemeLayout> = {}): Array<string> {
	const read = run_board_theme_codec_context.codec_of(HOST.api)
	const codec = { ...read, layout: { ...read.layout, ...extra } }
	const grid: Grid = Array.from({ length: HOST.layout.h }, () => row_of('', 'body', HOST.layout.w))

	contact_screen(codec, { grid, s: state_of(HOST.layout, ROW, tick), tick })

	return grid.map((row) => row.map(([ch]) => ch).join(''))
}

describe('run_board_theme_codec_field.contact_screen', () => {
	it('lays out LIFE, the equipment boxes, the mission log and the radar', () => {
		const rows = screen_at(0)
		const top = rows[HOST.layout.area_top] ?? ''

		expect(top).toContain('LIFE')
		expect(top).toContain('── MISSION LOG')
		expect(top).toContain('┌─ RADAR')
		expect(rows[6]).toContain('┌─ LANES')
		expect(rows[6]).toContain('┌─ PICKED UP')
	})

	it('types the mission log a line at a time', () => {
		expect(screen_at(4).join('\n')).not.toContain('> CONTACT')
		expect(screen_at(30).join('\n')).toContain(`NEW LANE #${HOST.layout.new_lane}`)
		expect(screen_at(30).join('\n')).toContain('> STAGE')
	})

	it('steps the lane count up once the new lane arrives', () => {
		expect(screen_at(13)[10]).toContain(' ······ ')
		expect(screen_at(14)[10]).toContain(' IN USE ')
	})
})

// The item-pickup label on the free row over the boxes: the line at column 1, the name centred over
// the PICKED UP box (columns 15–34), the line gone at 63 ticks and the name at 73.
const LABEL_Y = HOST.layout.area_top + 1
const NAME = `#${HOST.layout.new_lane}`
const LINE = `LANES X ${String(HOST.layout.lane_rows.length)}`
const LINE_X = 1
const NAME_X = 22
const LINE_TICKS = 63
const NAME_TICKS = 73

describe('run_board_theme_codec_field item-pickup label', () => {
	it('shows the lane count at the left edge and the new lane over PICKED UP', () => {
		const row = screen_at(0)[LABEL_Y] ?? ''

		expect(row.slice(LINE_X, NAME_X + NAME.length)).toBe(`${LINE.padEnd(NAME_X - LINE_X)}${NAME}`)
		expect(row.slice(0, LINE_X).trim()).toBe('')
	})

	it('reads LANES FULL in place of the count once no new lane can start', () => {
		const full = screen_at(0, { lanes_full: true })[LABEL_Y] ?? ''
		const free = screen_at(0, { lanes_full: false })[LABEL_Y] ?? ''

		expect(full.slice(LINE_X, NAME_X).trimEnd()).toBe('LANES FULL')
		expect(free.slice(LINE_X, NAME_X).trimEnd()).toBe(LINE)
	})

	it('drops the line before the name, then the name', () => {
		const name_shown = screen_at(LINE_TICKS)[LABEL_Y] ?? ''
		const gone = screen_at(NAME_TICKS)[LABEL_Y] ?? ''

		expect(name_shown.slice(LINE_X, NAME_X).trim()).toBe('')
		expect(name_shown.slice(NAME_X, NAME_X + NAME.length)).toBe(NAME)
		expect(gone.slice(LINE_X, NAME_X + NAME.length).trim()).toBe('')
	})

	it('names the label cells from the line to the name', () => {
		const codec = run_board_theme_codec_context.codec_of(HOST.api)
		const cells = run_board_theme_codec_field.pickup_cells(codec)

		expect(cells[0]).toStrictEqual({ y: LABEL_Y, x: LINE_X })
		expect(cells.at(-1)).toStrictEqual({ y: LABEL_Y, x: NAME_X + NAME.length - 1 })
		expect(cells).toHaveLength(NAME_X + NAME.length - LINE_X)
	})
})
