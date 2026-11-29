import type { DemoShown } from './run-board-demo-footer'
import type { SectionKey } from './run-board-fit'
import type { HitMap } from './run-board-hit'
import type { Icons } from './run-board-icons'
import type { Lamp } from './run-board-lamp-spots'
import type { CueName } from './run-board-sound-cues'
import type { Spot } from './run-board-spot'
import type { Theme } from './run-board-theme-defs'
import type { KeyedLine, TypingLine } from './run-board-type-rows'

// joshuafolkken/kit#9182: what a served board's server and a browser drawing the board say to each other
// when the browser draws (`run-board-web-tick.ts`). The browser runs the live board as a terminal does
// (`run-board-live.ts` → `watch`) and says, as `params`, what its second is drawn at — its size, folds,
// sound switch, theme, icons and look, and what demo mode's footer names. The server draws that second
// with the board's own tick and sends what the tick drew, as `base`: the frame's text before the theme
// restyles it, and where its spinners, lamps, colons, keyed rows and clicks are. Everything that moves
// between seconds is the browser's own. `hello` is what the launch says the browser starts from where
// it kept nothing.

const PARAMS_KIND = 'params' as const
const BASE_KIND = 'base' as const
const HELLO_KIND = 'hello' as const
// What a page that draws the board itself says first, so its seat starts no server-drawn view.
const DRAW_KIND = 'draw' as const

// What one browser's second is drawn at. `plain` is the board's look with no theme, which a theme run
// shows in none and a board with no lamp panel draws through (`run-board-live.ts` → `current`); `theme`
// and `icons` are those of the ports the browser's tick is handed. `stat` is demo mode's stat row of the
// browser's own frames, none outside demo mode.
interface BaseParameters {
	columns: number
	rows: number
	folded: ReadonlyArray<SectionKey>
	sound: boolean
	theme?: Theme | undefined
	icons?: Icons | undefined
	plain: boolean
	demo?: DemoShown | undefined
	stat?: string | undefined
}

interface ParametersMessage extends BaseParameters {
	type: typeof PARAMS_KIND
	// Counts the browser's params, so it knows the base drawn at the ones it said last.
	seq: number
}

// The typing a browser types on with: the rows typing and when the last one typed through — what the
// board has already seen stays on the server.
interface BaseTyping {
	lines: ReadonlyArray<TypingLine>
	done_ms?: number | undefined
}

// One drawn second: whether it was written through the plain ports, its text, and where the browser
// turns, types, blinks and reads clicks between seconds (`run-board-spin-turn.ts` → `Turning`).
interface Base {
	plain: boolean
	text: string
	spots: ReadonlyArray<Spot>
	lamps?: ReadonlyArray<Lamp> | undefined
	colons?: ReadonlyArray<Spot> | undefined
	keyed?: ReadonlyArray<KeyedLine> | undefined
	typing: BaseTyping
	alert_level?: number | undefined
	dated_clocks?: ReadonlyArray<string> | undefined
	hits: HitMap
}

// A base as sent: the params it answers, the server's clock as it was sent — which the browser sets its
// own by — and the cue this browser has not yet heard, where the round brought one.
interface BaseMessage extends Base {
	type: typeof BASE_KIND
	seq: number
	now: number
	cue?: CueName | undefined
}

// What the launch says a browser starts from where it kept nothing.
interface Hello {
	type: typeof HELLO_KIND
	theme: Theme | ''
	icons: Icons | undefined
	sound: boolean
	folded: ReadonlyArray<SectionKey>
}

// What tells two bases apart: everything but when one was sent and what it answers.
function key_of(base: Base): string {
	return JSON.stringify(base)
}

// The params a message says, in one order, so equal params are one key.
function parameters_in(message: BaseParameters): BaseParameters {
	return {
		columns: message.columns,
		rows: message.rows,
		folded: message.folded,
		sound: message.sound,
		theme: message.theme,
		icons: message.icons,
		plain: message.plain,
		demo: message.demo,
		stat: message.stat,
	}
}

const run_board_base = { BASE_KIND, DRAW_KIND, HELLO_KIND, PARAMS_KIND, key_of, parameters_in }

export { run_board_base }
export type { Base, BaseMessage, BaseParameters, BaseTyping, Hello, ParametersMessage }
