import { error_text } from '#scripts/lib/error-message'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'

// A live board whose theme throws as it is built or drawn — an installed add-on's most likely — drops to
// no theme and keeps running, the throw warned of once a theme (`run-board-theme-layer.ts`). Only a live
// board's run is guarded: a test's run lets the throw through, so a theme's own check fails on it.

// The theme values warned of in this process.
const warned = new Set<string>()

function warn_once(value: string, error: unknown): void {
	if (warned.has(value)) return
	warned.add(value)
	console.warn(
		`run:board: theme "${value}" threw while drawing (${error_text.message_of(error)}); the board shows no theme`,
	)
}

// `run` dropped to no theme after its theme threw `error`: its part ended, its keys given back and the
// board redrawn at once without it.
function dropped(run: ThemeRun, error: unknown): void {
	warn_once(run.value, error)
	run_board_theme_run.end_part(run)
	run.value = ''
	run.built = undefined
	run_board_theme_run.switched(run)
}

// `run`, dropped to no theme where its theme throws.
function guarded(run: ThemeRun): ThemeRun {
	run.on_throw = (error) => {
		dropped(run, error)
	}

	return run
}

const run_board_theme_drop = { guarded }

export { run_board_theme_drop }
