import type { Ask } from './run-board-sound-prepare-ask'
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

// What an ask of `theme` resolves: its first-showing sounds, the part it names, or the event's sound.
function needed(theme: Theme, { part, sound }: Omit<Ask, 'id' | 'theme'>): void {
	const { score } = THEME_DEFS[theme]

	if (part !== undefined) score.part(...part)
	else if (sound === undefined) {
		first_showing(theme)
	} else {
		score[sound.kind](sound.letters, sound.text)
	}
}

// Whether resolving the ask would render: the cheap look a full store ends at.
function is_lacking(theme: Theme, ask: Omit<Ask, 'id' | 'theme'>): boolean {
	return run_board_sound_wav.would_render(() => {
		needed(theme, ask)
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

// The ask of `theme` produced where the store lacks what it names, and what that took; throws where the
// store still lacks it after (a store that cannot be written), so the board is told it failed.
function prepared(theme: Theme, ask: Omit<Ask, 'id' | 'theme'> = {}): Prepared {
	const renders = run_board_sound_wav.render_count()
	const cpu_ms = thread_cpu_ms()
	const started_ms = performance.now()

	if (is_lacking(theme, ask)) {
		needed(theme, ask)
		if (is_lacking(theme, ask)) throw new Error(FAILED)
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
