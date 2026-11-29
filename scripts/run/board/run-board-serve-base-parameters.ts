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
// What demo mode's stat row says: digits, letters, spaces, its separators and the brackets around its
// worst frame (`run-board-timing-frames.ts` → `span_text`).
const STAT = /^[\w .·()-]*$/u
// A dropped message is said at most this often, so a browser cannot fill the server's log.
const TOLD_EVERY_MS = 10_000
const TOLD = { last_ms: -Infinity }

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

// The first field that kept a browser's params from being taken, by its name alone — nothing the
// browser wrote is echoed; none where they were taken or were no params.
function field_of(issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey> }>): string {
	return issues[0]?.path.map(String).join('.') ?? '?'
}

// Anything that says it is a browser's params.
const PARAMS_SHAPED = z.looseObject({ type: z.literal(run_board_base.PARAMS_KIND) })

function refused_field(value: unknown): string | undefined {
	if (!PARAMS_SHAPED.safeParse(value).success) return undefined
	const read = parameters.safeParse(value)

	return read.success ? undefined : field_of(read.error.issues)
}

// A browser's params dropped as invalid, said on the server's stderr, at most once in `TOLD_EVERY_MS`.
function tell_refused(value: unknown, now_ms: number): void {
	const field = refused_field(value)

	if (field === undefined || now_ms - TOLD.last_ms < TOLD_EVERY_MS) return
	TOLD.last_ms = now_ms
	console.error(
		`josh run:board --serve: dropped a browser's params: \`${field}\` is not one the board takes`,
	)
}

const run_board_serve_base_parameters = { DRAWING, parameters_of, tell_refused }

export type { DrawingMessage }

export { run_board_serve_base_parameters }
