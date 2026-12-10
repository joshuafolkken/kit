import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_theme_defs, type Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'
import { run_board_sound_prepare_ask, type Ask } from './run-board-sound-prepare-ask'
import { run_board_sound_wav } from './run-board-sound-wav'

// What a theme's first showing resolves (`run-board-sound-showing.ts` → `warm`), only ever made on the
// preparer's thread (`run-board-sound-prepare-loop.ts`): its NOTICE, the board
// appearing, its typing at its letter pace, its typed end and its primed samples
// (`run-board-sound-prime.ts`), with any of its parts the board asked for. Each is named before it is
// rendered (`run-board-sound-wav.ts`), so a sound the store holds is found and one it lacks is rendered
// and written once; a first showing after its theme was prepared renders nothing.

const { THEME_DEFS } = run_board_theme_defs
const { LETTER_MS } = run_board_theme_host_state

// One theme prepared: how many sounds it rendered, and the thread's CPU and the wall time it took.
interface Prepared {
	theme: Theme
	renders: number
	cpu_ms: number
	wall_ms: number
}

const FAILED = 'run:board: a prepared theme still lacks a sound — its store could not be written'

// The theme's first-showing sounds resolved, its primed samples kept; the sounds' handles. Its typing
// at its opening line's pace and at the pace its events type at where the theme sets none of its own
// (F53: the trill clicks at the pace of the place typing, `run-board-theme-sound.ts` → `voice_of`); a
// pace its module sets is asked ahead on its own (`typing_ask`, `run-board-sound-showing.ts`).
function first_showing(theme: Theme): Array<string | undefined> {
	const { score, typing, typed_end, intro } = THEME_DEFS[theme]
	const paces = new Set([intro.letter_ms, LETTER_MS])
	const typings = [...paces].map((letter_ms) => typing(letter_ms))
	const files = [score.notice(), score.appear(), ...typings, typed_end()]

	score.prime()

	return files
}

// What a single ask of `theme` resolves: the palette's sound it names, the part it names, the event's
// sound, or its typing loop at the pace it names.
function single(theme: Theme, { part, sound, typing, named }: Omit<Ask, 'id' | 'theme'>): void {
	const definition = THEME_DEFS[theme]

	if (named !== undefined) definition.score.sound(named)
	else if (part !== undefined) definition.score.part(...part)
	else if (sound === undefined) definition.typing(typing ?? definition.intro.letter_ms)
	else definition.score[sound.kind](sound.letters, sound.text)
}

// What an ask of `theme` resolves, in the sound variant it was asked with: its first-showing sounds,
// or the single sound it names.
function needed(theme: Theme, ask: Omit<Ask, 'id' | 'theme'>): void {
	run_board_sound_codec_variant.within(ask.variant, () => {
		if (run_board_sound_prepare_ask.is_single(ask)) single(theme, ask)
		else first_showing(theme)
	})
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

// A thread whose CPU time is not read: a test's, or one whose host cannot (`LoopHost.cpu_ms`).
function no_cpu_ms(): number {
	return 0
}

// The ask of `theme` produced where the store lacks what it names, and what that took — the thread's
// CPU read by `read_cpu_ms`; throws where the store still lacks it after (a store that cannot be
// written), so the board is told it failed.
function prepared(
	theme: Theme,
	ask: Omit<Ask, 'id' | 'theme'> = {},
	read_cpu_ms: () => number = no_cpu_ms,
): Prepared {
	const renders = run_board_sound_wav.render_count()
	const cpu_ms = read_cpu_ms()
	const started_ms = performance.now()

	if (is_lacking(theme, ask)) {
		needed(theme, ask)
		if (is_lacking(theme, ask)) throw new Error(FAILED)
	}

	return {
		theme,
		renders: run_board_sound_wav.render_count() - renders,
		cpu_ms: read_cpu_ms() - cpu_ms,
		wall_ms: performance.now() - started_ms,
	}
}

const run_board_sound_prepare = { first_showing, is_theme, prepared }

export { run_board_sound_prepare, type Prepared }
