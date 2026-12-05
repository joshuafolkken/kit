import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Grid, Point } from './run-board-theme-host-types'

// A flash's afterglow (`run-board-theme-host-flash.ts`): a cell the flash has just left carries a mark —
// the share of the flash still showing, the flash's style and the cell's own — and the frame, where the
// theme's colors and its wash are known (`run-board-theme-host-frame.ts` → `drawn`), blends each marked
// cell's own look toward the flash by that share. Its letters go from the flash's color to their own; its
// ground from the flash's to its own, its wash's where it has none, and black, the screen's ground (the
// served page's terminal), where the theme lays no wash either. Each distinct mark (and wash, where one is
// read) is blended once a frame, not once a cell.

const { ESC, bg, fg, mixed } = run_board_theme_host_grid
const MARK = '\u{1F}glow'
const SEP = '\u{1F}'
// A color's whole sequence, its escape the one character before the bracket.
const FG_OF = /.\[38;2;(\d+;\d+;\d+)m/u
const BG_OF = /.\[48;2;(\d+;\d+;\d+)m/u
// The screen's own ground where a cell and its theme lay none: the served page's black.
const SCREEN_GROUND = '0;0;0'

// What a frame knows of a cell's look: a style's SGR (a role's through the theme's colors), the wash at
// a point ('' for none), and the theme's body color for letters with no color of their own.
interface GlowLook {
	painted: (style: string) => string
	wash: (at: Point) => string
	body: string
}

// An SGR split into its colors and the rest (bold, dim).
interface Colors {
	fg: string | undefined
	bg: string | undefined
	rest: string
}

// A marked cell's parts: the share of the flash, its style, the cell's own style.
interface Mark {
	share: number
	flash: string
	own: string
}

function is_marked(style: string): boolean {
	return style.startsWith(MARK)
}

// A mark's parts.
function mark_of(style: string): Mark {
	const body = style.slice(MARK.length)
	const share_end = body.indexOf(SEP)
	const flash_end = body.indexOf(SEP, share_end + 1)

	return {
		share: Number(body.slice(0, share_end)),
		flash: body.slice(share_end + 1, flash_end),
		own: body.slice(flash_end + 1),
	}
}

// `own` marked to show `share` of `flash` over it; a cell another flash's glow marked takes this one's
// over its own look.
function marked(share: number, flash: string, own: string): string {
	const under = is_marked(own) ? mark_of(own).own : own

	return `${MARK}${String(share)}${SEP}${flash}${SEP}${under}`
}

function colors_of(sgr: string): Colors {
	return {
		fg: FG_OF.exec(sgr)?.[1],
		bg: BG_OF.exec(sgr)?.[1],
		rest: sgr.replace(FG_OF, '').replace(BG_OF, ''),
	}
}

// The ground a blend starts from: the cell's own, else its wash, else the screen's.
function ground_of(own: Colors, wash: string): string {
	return own.bg ?? (wash === '' ? SCREEN_GROUND : wash)
}

// The ground of `own` with `share` of `flash`'s over it: its own where the flash lays none.
function blended_ground(flash: Colors, own: Colors, share: number, wash: string): string {
	if (flash.bg === undefined) return own.bg === undefined ? '' : bg(own.bg)

	return bg(mixed(ground_of(own, wash), flash.bg, share))
}

// `own` with `share` of `flash` over it; a ground only where either has one.
function blended(mark: Mark, own: Colors, wash: string, body: string): string {
	const flash = colors_of(mark.flash)
	const letters = own.fg ?? body
	const lit = mixed(letters, flash.fg ?? letters, mark.share)

	return `${fg(lit)}${own.rest}${blended_ground(flash, own, mark.share, wash)}`
}

// One frame's blends, each worked out once: by mark, and by mark and wash where the wash is read.
interface GlowPass {
	look: GlowLook
	kept: Map<string, string>
}

function needs_wash(mark: Mark, own: Colors): boolean {
	return own.bg === undefined && BG_OF.test(mark.flash)
}

// The finished SGR of a marked style at `at`.
function resolved(pass: GlowPass, style: string, at: Point): string {
	const mark = mark_of(style)
	const own = colors_of(mark.own.startsWith(ESC) ? mark.own : pass.look.painted(mark.own))
	const wash = needs_wash(mark, own) ? pass.look.wash(at) : ''
	const key = `${style}${SEP}${wash}`
	const known = pass.kept.get(key)

	if (known !== undefined) return known
	const sgr = blended(mark, own, wash, pass.look.body)

	pass.kept.set(key, sgr)

	return sgr
}

function glow_row(pass: GlowPass, row: Grid[number], y: number): void {
	for (const [x, cell] of row.entries()) {
		if (is_marked(cell[1])) row[x] = [cell[0], resolved(pass, cell[1], { x, y })]
	}
}

// Every marked cell of `grid` finished in the look the frame gives.
function glowed(grid: Grid, look: GlowLook): void {
	const pass: GlowPass = { look, kept: new Map() }

	for (const [y, row] of grid.entries()) glow_row(pass, row, y)
}

const run_board_theme_host_glow = { glowed, is_marked, marked }

export { run_board_theme_host_glow }
export type { GlowLook }
