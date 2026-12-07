import { run_board_icons, type Icons } from './run-board-icons'
import { run_board_serve, type Surface, type Watch } from './serve/run-board-serve'
import { run_board_serve_option, type ServeOptions } from './serve/run-board-serve-option'
import { run_board_sound_option } from './sound/run-board-sound-option'
import { run_board_theme, type Theme } from './theme/run-board-theme'

// What a board a person sees is drawn with: its theme, its icons (`run-board-icons.ts`) and the
// launch's sound, none where the saved switch decides (`run-board-sound-option.ts`) — read off
// `josh run:board`'s arguments here, with the arguments left for `run-board-cli.ts`.
interface BoardLook {
	theme: Theme | undefined
	icons: Icons
	is_sound_on?: boolean | undefined
	// joshuafolkken/kit#9182: a served board is live with no terminal drawing it, and is watched by
	// sending its rounds to the browsers in place of the one board a terminal draws (`run-board-serve.ts`).
	surface?: Surface | undefined
	watch?: Watch | undefined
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
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const SERVED_NOTICE = 'run:board is served at'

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

// The look of a served board carries the browsers it is drawn on, the address said once its port is
// bound — before the board holds this terminal's output (`run-board-output-hold.ts`); none where the
// port could not be bound, the reason said.
async function served_look(choice: LookChoice): Promise<BoardLook | undefined> {
	if (choice.serve === undefined) return choice.look
	const started = await run_board_serve.start(choice.serve)

	if ('failure' in started) {
		process.stderr.write(`${started.failure}\n`)

		return undefined
	}

	process.stdout.write(`${SERVED_NOTICE} ${started.url}\n`)

	return { ...choice.look, surface: started.surface, watch: started.watch }
}

// `draw` run with the choice's look, answering the command's exit code.
async function draw_chosen(
	choice: LookChoice,
	draw: (look: BoardLook) => Promise<void>,
): Promise<number> {
	const look = await served_look(choice)

	if (look === undefined) return FAILURE_EXIT_CODE
	await draw(look)

	return SUCCESS_EXIT_CODE
}

const run_board_look = { CHAT_FLAG, EVERY_FLAG, choice_of, draw_chosen }

export { run_board_look }
export type { BoardLook, LookChoice }
