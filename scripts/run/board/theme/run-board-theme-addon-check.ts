import { z } from 'zod'
import type { ThemeAddon } from './addon/run-board-theme-addon-api'

// Whether what an installed add-on package exports is an add-on this kit can draw: its `api` one this
// kit reads, its shape the add-on contract's (`addon/run-board-theme-addon-api.ts` → `ThemeAddon`), and
// its value the one its package name gives (`run-board-theme-addon-find.ts`), its display name no other
// theme's name. A package that is not is
// skipped with the reason its warning gives; the check reads the data's shape, not every number in it.

const API = 1
const part_schema = z.looseObject({})
const sound_schema = z.looseObject({ peak: z.number(), layers: z.array(z.unknown()) })
const palette_schema = z.looseObject({ name: z.string(), notice: part_schema, row: part_schema })
const intro_schema = z.looseObject({ line: z.string(), letter_ms: z.number() })
const addon_sound_schema = z.looseObject({
	palette: palette_schema,
	letter: sound_schema,
	end: sound_schema,
})
const definition_schema = z.looseObject({
	display: z.string().optional(),
	intro: intro_schema,
	sound: addon_sound_schema,
})
const addon_schema = z.looseObject({
	value: z.string(),
	aliases: z.array(z.string()),
	def: definition_schema,
	factory: z.custom((value) => typeof value === 'function'),
})

// An add-on fit to draw, or why not.
type Checked = { addon: ThemeAddon } | { reason: string }

function is_record(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === 'object' && value !== null
}

function fits(exported: unknown): exported is ThemeAddon {
	return addon_schema.safeParse(exported).success
}

// Where `exported` first leaves the contract: the path of its first issue.
function misfit_of(exported: unknown): string {
	const issue = addon_schema.safeParse(exported).error?.issues[0]

	return issue === undefined ? 'its shape' : `ADDON.${issue.path.join('.')}: ${issue.message}`
}

// Why a contract-fit `addon` is not the add-on of `value`: its value is not the one its package name
// gives, or its display name is a name `taken` holds for another theme; none where it is.
function name_refusal(
	addon: ThemeAddon,
	value: string,
	taken: ReadonlyMap<string, string>,
): string | undefined {
	if (addon.value !== value) {
		return `its value "${addon.value}" is not "${value}", the name its package gives`
	}

	const { display } = addon.def
	const owner = display === undefined ? undefined : taken.get(display)

	if (owner === undefined || owner === value) return undefined

	return `its display name "${String(display)}" names ${owner}`
}

// `exported` — a package's `ADDON` export — checked against the contract, the value `value` and `taken`,
// every name other themes hold (a value, display name or alias) to the value it names.
function checked(exported: unknown, value: string, taken: ReadonlyMap<string, string>): Checked {
	if (!is_record(exported)) return { reason: 'it exports no ADDON' }

	if (exported['api'] !== API) {
		return {
			reason: `api ${String(exported['api'])} is not supported (this kit reads api ${String(API)})`,
		}
	}

	if (!fits(exported)) {
		return { reason: `its ADDON does not fit the add-on contract (${misfit_of(exported)})` }
	}

	const reason = name_refusal(exported, value, taken)

	return reason === undefined ? { addon: exported } : { reason }
}

const run_board_theme_addon_check = { checked }

export { run_board_theme_addon_check }
