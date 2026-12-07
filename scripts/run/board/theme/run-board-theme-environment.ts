import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { lane_environment } from '#scripts/lane/lane-environment'
import type { ThemeValue } from './run-board-theme-run'

// Where a board on a terminal keeps a theme switched to in demo mode: `JOSH_BOARD_THEME` in the
// checkout's `.env`, which the next launch reads. It is the terminal store's `save_theme`
// (`run-board-fold-store.ts`), apart from the keys that switch the theme (`run-board-theme-keys.ts`) so
// a board watched in a browser (joshuafolkken/kit#9182), which keeps its theme in the browser, carries
// no file write.

const THEME_VARIABLE = 'JOSH_BOARD_THEME'

// The `.env` kit reads its environment from: the working directory's.
function environment_file(): string {
	return path.join(process.cwd(), '.env')
}

// `JOSH_BOARD_THEME=<value>` written into `file`, its line replaced or added, no other line touched;
// none (`0`) is an empty value.
function save_theme(value: ThemeValue, file: string = environment_file()): void {
	const content = existsSync(file) ? readFileSync(file, 'utf8') : ''

	writeFileSync(file, lane_environment.upsert_assignment(content, THEME_VARIABLE, value))
}

// A switched theme saved; a `.env` that cannot be written leaves the board running on it unsaved.
function saved(value: ThemeValue): void {
	try {
		save_theme(value)
	} catch {
		// The next launch starts in the theme it was given, as it did before demo mode switched one.
	}
}

const run_board_theme_environment = { save_theme, saved }

export { run_board_theme_environment }
