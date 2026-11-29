import { z } from 'zod'
import { run_board_base, type ParametersMessage } from './run-board-base'
import { run_board_demo_footer } from './run-board-demo-footer'
import type { SectionKey } from './run-board-fit'
import { run_board_fold } from './run-board-fold'
import { run_board_icons } from './run-board-icons'
import { run_board_theme_defs, type Theme } from './run-board-theme-defs'
import { run_board_theme_run, type ThemeValue } from './run-board-theme-run'

// joshuafolkken/kit#9182: a drawing browser's params (`run-board-base.ts`) as the server takes them. What a
// browser says is never trusted: its shape and lengths are bounded, and every name in it must be one
// of the board's own — a section, a theme, an icon set, an item demo mode's footer names — or the
// whole message is dropped, so what is left only ever picks among the board's own values.

// The longest side a browser may ask for, the longest stat row, and the most sections.
const MAX_SIDE = 1000
const MAX_STAT = 64
const MAX_SECTIONS = 32
// What demo mode's stat row says: digits, letters, spaces and its separators (`run-board-timing-frames.ts`).
const STAT = /^[\w .·-]*$/u

// A name that is one of `names`.
function one_of<Name extends string>(names: ReadonlyArray<Name>): z.ZodType<Name> {
	const known: ReadonlySet<unknown> = new Set(names)

	return z.custom<Name>((value) => typeof value === 'string' && known.has(value))
}

const side = z.number().int().min(1).max(MAX_SIDE)
const demo = z.object({
	value: one_of<ThemeValue>(run_board_theme_run.THEME_VALUES),
	effect: one_of(run_board_demo_footer.EFFECTS).optional(),
})
const parameters = z.object({
	type: z.literal(run_board_base.PARAMS_KIND),
	seq: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
	columns: side,
	rows: side,
	folded: z.array(one_of<SectionKey>(run_board_fold.SECTIONS)).max(MAX_SECTIONS),
	sound: z.boolean(),
	theme: one_of<Theme>(run_board_theme_defs.THEMES).optional(),
	icons: z.enum(run_board_icons.ICONS).optional(),
	plain: z.boolean(),
	demo: demo.optional(),
	stat: z.string().max(MAX_STAT).regex(STAT).optional(),
})

// The params a browser said; none where any part is not the board's own.
function parameters_of(value: unknown): ParametersMessage | undefined {
	const read = parameters.safeParse(value)

	return read.success ? read.data : undefined
}

// What a drawing browser says to its seat: that it draws, then its params as they change.
type DrawingMessage = ParametersMessage | { type: typeof run_board_base.DRAW_KIND }

const DRAWING: z.ZodType<DrawingMessage> = z.discriminatedUnion('type', [
	z.object({ type: z.literal(run_board_base.DRAW_KIND) }),
	parameters,
])

const run_board_serve_base_parameters = { DRAWING, parameters_of }

export type { DrawingMessage }

export { run_board_serve_base_parameters }
