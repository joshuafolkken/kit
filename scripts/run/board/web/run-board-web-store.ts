import type { SectionKey } from '#scripts/run/board/run-board-fit'
import { run_board_fold } from '#scripts/run/board/run-board-fold'
import type { KeyInput } from '#scripts/run/board/run-board-keys'
import { run_board_theme_defs, type Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import type { ThemeValue } from '#scripts/run/board/theme/run-board-theme-run'
import type { Hello } from '#scripts/run/board/wire/run-board-wire-message'

// joshuafolkken/kit#9182: a browser board's store (`KeyInput.store`): the folds, the theme and the sound
// switch kept in this browser's `localStorage`, in the record the page keeps its text size in too
// (`run-board-serve-page.ts` → `STORE_KEY`). A record of another version, or none, reads as nothing
// kept: the
// launch's own, which the server said (`Hello`). A browser that refuses the storage draws the board
// keeping nothing.

// Where the page keeps its record, and the record's version.
interface StoreAt {
	key: string
	version: number
}

type Kept = Readonly<Record<string, unknown>>

const SECTION_NAMES: ReadonlySet<unknown> = new Set(run_board_fold.SECTIONS)

type Store = NonNullable<KeyInput['store']>

// A record of `version`; none where `value` is not one.
function record_of(value: unknown, version: number): Kept | undefined {
	if (typeof value !== 'object' || value === null) return undefined

	return Reflect.get(value, 'version') === version ? { ...value } : undefined
}

// The record kept, none where there is none, it is another version's, or the storage is refused.
function kept_of(at: StoreAt): Kept | undefined {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(at.key) ?? 'null')

		return record_of(value, at.version)
	} catch {
		return undefined
	}
}

// `part` kept beside what is kept already.
function keep(at: StoreAt, part: Kept): void {
	try {
		localStorage.setItem(at.key, JSON.stringify({ ...kept_of(at), ...part, version: at.version }))
	} catch {
		// the board is drawn without keeping anything
	}
}

function is_section(name: unknown): name is SectionKey {
	return SECTION_NAMES.has(name)
}

// The folds kept, only the sections the board has; none where none are kept.
function folded_of(kept: Kept | undefined): ReadonlySet<SectionKey> | undefined {
	const folded = kept?.['folded']

	return Array.isArray(folded) ? new Set(folded.filter((name) => is_section(name))) : undefined
}

// The theme kept, only one the board has; none where none is kept.
function theme_of(at: StoreAt): ThemeValue | undefined {
	const theme = kept_of(at)?.['theme']

	return run_board_theme_defs.THEME_VALUES.find((value) => value === theme)
}

// The theme a browser board starts in: the one kept — none among them — else the launch's; none where
// the launch names a theme this bundle lacks (an add-on the served bundle was built without).
function launch_theme(at: StoreAt, hello: Hello): Theme | undefined {
	const value = theme_of(at) ?? hello.launch.theme

	return value === '' || !run_board_theme_defs.is_value(value) ? undefined : value
}

function sound_of(at: StoreAt, hello: Hello): boolean {
	const sound = kept_of(at)?.['sound']

	return typeof sound === 'boolean' ? sound : hello.launch.sound
}

// The store, its sound switch told to the page's button as it is saved.
function store_of(at: StoreAt, hello: Hello, said: (is_on: boolean) => void): Store {
	return {
		load: () => folded_of(kept_of(at)) ?? new Set(hello.launch.folded),
		save: (folded) => {
			keep(at, { folded: [...folded] })
		},
		load_sound: () => sound_of(at, hello),
		save_sound: (is_on) => {
			keep(at, { sound: is_on })
			said(is_on)
		},
		save_theme: (theme) => {
			keep(at, { theme })
		},
	}
}

const run_board_web_store = { launch_theme, sound_of, store_of }

export { run_board_web_store }
export type { StoreAt }
