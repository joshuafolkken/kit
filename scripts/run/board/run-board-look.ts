import { run_board_icons, type Icons } from './run-board-icons'
import type { Surface } from './run-board-serve'
import { run_board_serve_option, type ServeOptions } from './run-board-serve-option'
import { run_board_sound_option } from './run-board-sound-option'
import { run_board_theme, type Theme } from './run-board-theme'

// What a board a person sees is drawn with: its theme, its icons (`run-board-icons.ts`) and the
// launch's sound, none where the saved switch decides (`run-board-sound-option.ts`) — read off
// `josh run:board`'s arguments here, with the arguments left for `run-board-cli.ts`.
interface BoardLook {
	theme: Theme | undefined
	icons: Icons
	is_sound_on?: boolean | undefined
	// joshuafolkken/kit#9182: the browsers a served board is drawn on in place of the terminal.
	surface?: Surface | undefined
}

// `serve` is the serving `--serve` asked for (`run-board-serve-option.ts`); none draws on the terminal.
interface LookChoice {
	look: BoardLook
	argv: Array<string>
	serve?: ServeOptions | undefined
}

// The line said before the usage where the theme or the icons name none.
interface Refused {
	refusal: string
}

const CHAT_FLAG = '--chat'
const EVERY_FLAG = '--every'
const PASSED_ON_FLAGS: ReadonlySet<string> = new Set([CHAT_FLAG, EVERY_FLAG])
const REFUSED: Refused = { refusal: '' }

// `--chat` and `--every` never take the theme or the icons, so a `JOSH_BOARD_THEME` or a
// `JOSH_BOARD_ICONS` naming none never refuses them.
function theme_environment(argv: ReadonlyArray<string>): NodeJS.ProcessEnv {
	return argv.some((argument) => PASSED_ON_FLAGS.has(argument)) ? {} : process.env
}

// The theme and the icons the arguments, else the environment, name, with the arguments left; the
// refusal line where either names none.
function look_of(
	argv: ReadonlyArray<string>,
	environment: NodeJS.ProcessEnv,
): LookChoice | Refused {
	const sounded = run_board_sound_option.split(argv)

	if (sounded === undefined) return REFUSED
	const themed = run_board_theme.choose(sounded.argv, environment)

	if (themed === undefined) return { refusal: run_board_theme.refusal(sounded.argv, environment) }
	const drawn = run_board_icons.choose(themed.argv, environment, themed.theme)

	if (drawn === undefined) return { refusal: run_board_icons.refusal(themed.argv, environment) }
	const look = { theme: themed.theme, icons: drawn.icons, is_sound_on: sounded.is_on }

	return { look, argv: drawn.argv }
}

// joshuafolkken/kit#9182: `--serve` draws the live board alone, so it is refused beside a mode's flag.
function choice_of(argv: ReadonlyArray<string>): LookChoice | Refused {
	const served = run_board_serve_option.split(argv)

	if (served === undefined) return REFUSED
	const choice = look_of(served.argv, theme_environment(served.argv))

	if ('refusal' in choice) return choice
	const is_refused = served.serve !== undefined && choice.argv.length > 0

	return is_refused ? REFUSED : { ...choice, serve: served.serve }
}

const run_board_look = { CHAT_FLAG, EVERY_FLAG, choice_of }

export { run_board_look }
export type { BoardLook, LookChoice }
