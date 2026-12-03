import type { PartAsk } from './run-board-sound-prepare-book'
import { run_board_sound_wav } from './run-board-sound-wav'
import { run_board_theme_defs, type Theme } from './run-board-theme-defs'

// What a theme's first showing resolves (`run-board-live-sound.ts` → `warm`), and the same made ready
// ahead of it on the preparer's thread (`run-board-sound-prepare-loop.ts`): its NOTICE, the board
// appearing, its typing at its letter pace, its typed end and its primed samples
// (`run-board-sound-prime.ts`), with any of its parts the board asked for. Each is named before it is
// rendered (`run-board-sound-wav.ts`), so a sound the store holds is found and one it lacks is rendered
// and written once; a first showing after its theme was prepared renders nothing.

const { THEME_DEFS, THEMES } = run_board_theme_defs

// One theme prepared: how many sounds it rendered, and the thread's CPU and the wall time it took.
interface Prepared {
	theme: Theme
	renders: number
	cpu_ms: number
	wall_ms: number
}

const MS_PER_MICROSECOND = 0.001
const FAILED = 'run:board: a prepared theme still lacks a sound — its store could not be written'

// The theme's first-showing sounds resolved, its primed samples kept; the sounds' handles.
function first_showing(theme: Theme): Array<string | undefined> {
	const { score, typing, typed_end, intro } = THEME_DEFS[theme]
	const files = [score.notice(), score.appear(), typing(intro.letter_ms), typed_end()]

	score.prime()

	return files
}

// The theme's first-showing sounds and `parts` resolved.
function needed(theme: Theme, parts: ReadonlyArray<PartAsk>): void {
	first_showing(theme)
	for (const [name, ms] of parts) THEME_DEFS[theme].score.part(name, ms)
}

// Whether resolving `theme` and `parts` would render: the cheap look a full store ends at.
function is_lacking(theme: Theme, parts: ReadonlyArray<PartAsk>): boolean {
	return run_board_sound_wav.would_render(() => {
		needed(theme, parts)
	})
}

function is_theme(value: unknown): value is Theme {
	return typeof value === 'string' && Object.hasOwn(THEME_DEFS, value)
}

// The themes to prepare, in order: each of `first` that names one (the shown theme, then the saved
// one), then every other as the board lists them.
function order_of(first: ReadonlyArray<unknown>): Array<Theme> {
	return [...new Set([...first.filter((theme) => is_theme(theme)), ...THEMES])]
}

function thread_cpu_ms(): number {
	const { user, system } = process.threadCpuUsage()

	return (user + system) * MS_PER_MICROSECOND
}

// `theme` and `parts` produced where the store lacks any of them, and what that took; throws where the
// store still lacks one after (a store that cannot be written), so the board is told it failed.
function prepared(theme: Theme, parts: ReadonlyArray<PartAsk> = []): Prepared {
	const renders = run_board_sound_wav.render_count()
	const cpu_ms = thread_cpu_ms()
	const started_ms = performance.now()

	if (is_lacking(theme, parts)) {
		needed(theme, parts)
		if (is_lacking(theme, parts)) throw new Error(FAILED)
	}

	return {
		theme,
		renders: run_board_sound_wav.render_count() - renders,
		cpu_ms: thread_cpu_ms() - cpu_ms,
		wall_ms: performance.now() - started_ms,
	}
}

const run_board_sound_prepare = { first_showing, is_theme, order_of, prepared }

export { run_board_sound_prepare, type Prepared }
