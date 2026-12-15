import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { run_board_theme_host_demo_compare_fixture } from './run-board-theme-host-demo-compare-fixture'
import { run_board_theme_host_fixture } from './run-board-theme-host-fixture'
import type { ThemeModule } from './run-board-theme-host-types'

// joshuafolkken/kit#9651: the demo comparators run on the snaps they are handed, read from no file.

const { HOST, snap_text } = run_board_theme_host_fixture
const {
	expect_demo_snaps,
	expect_level_at_edge,
	frame_at,
	level_moved,
	snap_mismatches,
	snaps_of,
} = run_board_theme_host_demo_compare_fixture

// The columns left of the rule's end a level display moves across (the fixture's own reach).
const LEVEL_REACH = 24
const GREY = '1;1;1'
const QUIET: ThemeModule = {
	name: 'QUIET',
	colors: {
		body: GREY,
		rule: GREY,
		ok: GREY,
		red: GREY,
		warn: GREY,
		hi: GREY,
		type: GREY,
		notice: GREY,
	},
	draw: () => undefined,
}
const QUIET_TEXT = snap_text(frame_at(QUIET, 'i', 0))

function gzipped(...rows: ReadonlyArray<{ key: string; text: string }>): Uint8Array {
	return gzipSync(rows.map((row) => JSON.stringify(row)).join('\n'))
}

describe('run_board_theme_host_demo_compare_fixture.snaps_of', () => {
	it('reads each gzipped JSON line as a snap of its key’s theme, event and tick', () => {
		expect(snaps_of(gzipped({ key: '7i12', text: 'a' }, { key: '7x0', text: 'b' }))).toStrictEqual([
			{ key: '7i12', theme: 7, event: 'i', tick: 12, text: 'a' },
			{ key: '7x0', theme: 7, event: 'x', tick: 0, text: 'b' },
		])
	})

	it('refuses a key that names no demo event', () => {
		expect(() => snaps_of(gzipped({ key: '7z1', text: '' }))).toThrow('Not a demo snap key: 7z1')
	})
})

describe('run_board_theme_host_demo_compare_fixture comparators', () => {
	it('finds no difference on the handed snaps a theme draws, and one where it draws another', () => {
		const same = snaps_of(gzipped({ key: '9i0', text: QUIET_TEXT }))
		const other = snaps_of(gzipped({ key: '9i0', text: `${QUIET_TEXT}x` }))

		expect(snap_mismatches(() => QUIET, same)).toStrictEqual([])
		expect_demo_snaps(() => QUIET, same)
		expect(snap_mismatches(() => QUIET, other).map(({ key }) => key)).toStrictEqual(['9i0'])
		expect(
			snap_mismatches(
				() => QUIET,
				other,
				() => '',
			),
		).toStrictEqual([])
	})

	it('fails a comparison handed no snaps', () => {
		expect(() => {
			expect_demo_snaps(() => QUIET, [])
		}).toThrow()
	})
})

describe('run_board_theme_host_demo_compare_fixture level checks', () => {
	it('blanks the columns a level moves across on a row showing it, and leaves other rows', () => {
		const { edge, level_spot } = HOST.layout
		const full = 'x'.repeat(edge)
		const moved = `${'x'.repeat(edge - LEVEL_REACH)}${' '.repeat(LEVEL_REACH)}`
		const rows = Array.from({ length: level_spot.y + 3 }, () => full)
		const labelled = `LEVEL${full.slice('LEVEL'.length)}`

		rows[level_spot.y + 1] = labelled
		const masked = level_moved(/LEVEL/u)('9i0', rows.join('\n')).split('\n')

		expect(masked[level_spot.y]).toBe(moved)
		expect(masked[level_spot.y + 1]).toBe(`LEVEL${moved.slice('LEVEL'.length)}`)
		expect(masked[level_spot.y + 2]).toBe(full)
	})

	it('fails a level check on snaps where the level never shows', () => {
		const same = snaps_of(gzipped({ key: '9i0', text: QUIET_TEXT }))

		expect(() => {
			expect_level_at_edge(() => QUIET, same, /NO SUCH LEVEL/u)
		}).toThrow()
	})
})
