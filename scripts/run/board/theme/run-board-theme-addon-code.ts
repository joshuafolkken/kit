import { readFileSync } from 'node:fs'
import { run_board_sound_name } from '#scripts/run/board/sound/run-board-sound-name'
import type { ThemeAddon } from './addon/run-board-theme-addon-api'

// An installed add-on's code digest: the digest of the text of the one file it is imported from — a
// theme's bundled `dist/index.js` (`theme/theme-build.ts`) — so its WAVs are named apart when its code
// changes, a computed sound part (a function, which `JSON.stringify` drops) included
// (`run-board-theme-addons.ts` → `sound_name_of`). The text alone is hashed, never its path, so the names
// are the same on every machine. The terminal's loader (`run-board-theme-addon-load.ts`) and the browser
// bundle's installed list (`scripts/build/build-board-web.ts` → `installed_source`) both read it here.

// An add-on as kit holds it: the add-on, with the digest of the code it was loaded from where kit loaded
// it from a file. Kit's own, not the add-on contract's.
interface InstalledAddon<Value extends string = string> extends ThemeAddon<Value> {
	readonly code_digest?: string
}

// The digest of the code text at `file`.
function digest_of(file: string): string {
	return run_board_sound_name.digest(readFileSync(file, 'utf8'))
}

// `addon` with the digest of the code at `file`, its own object left as it is.
function with_code(addon: ThemeAddon, file: string): InstalledAddon {
	return { ...addon, code_digest: digest_of(file) }
}

const run_board_theme_addon_code = { digest_of, with_code }

export { run_board_theme_addon_code }
export type { InstalledAddon }
