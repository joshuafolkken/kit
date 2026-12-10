import { run_board_theme_host_sample, type DemoKey } from './theme/host/run-board-theme-host-sample'
import type { PartName } from './theme/host/run-board-theme-host-types'

// Demo mode's keys on a live board (joshuafolkken/kit#8917, Issue 4-4), read by the keys that play them
// (`run-board-theme-keys.ts`) and by the footer that names them (`run-board-demo-footer.ts`): `/` enters
// and leaves it, `s` `a` `d` `w` play the demo's IDLE, PROGRESS, ROW and NOTICE, `q` and `e` the opening
// and the ending. The works' keys are `THEME_KEYS`, one per place in `run_board_theme_run.THEME_VALUES`:
// the digits for the first ten, then `y`. `f` switches the effects' motion between ticks off and on
// (`ThemeRun.is_smooth`), so the steps of the tick and the smooth motion compare live; `c` steps the
// frame ceiling through its stops (`run-board-demo-switches.ts`), so frame rates compare live too; `r`,
// on the codec, enters its sound demo (`run-board-theme-sound-demo.ts`), so its sounds compare by ear.

const DEMO_KEY = '/'
const SMOOTH_KEY = 'f'
const SMOOTH_NAME = 'SMOOTH'
const CEILING_KEY = 'c'
const CEILING_NAME = 'FPS'
// The codec's sound demo (`run-board-theme-sound-demo.ts`): on the codec alone, and never among
// a served page's buttons, whose grid holds a keyboard row of four.
const SOUND_KEY = 'r'
const SOUND_NAME = 'SOUND'
const THEME_KEYS = '0123456789y'
const EVENT_OF_KEY: ReadonlyMap<string, DemoKey> = new Map([
	['s', 'i'],
	['a', 'p'],
	['d', 'r'],
	['w', 'n'],
])
const PART_OF_KEY: ReadonlyMap<string, PartName> = new Map([
	['q', 'opening'],
	['e', 'ending'],
])
// The switches' keys and what each switches, as the footer and the served page's buttons say it.
const SWITCH_NAMES: ReadonlyMap<string, string> = new Map([
	[SMOOTH_KEY, SMOOTH_NAME],
	[CEILING_KEY, CEILING_NAME],
])

const EVENTS = run_board_theme_host_sample.demo_events('')

// The name of what a demo key plays — an event's (`NOTICE`) or a part's (`OPENING`) — as the footer and
// the served page's buttons say it; none for a key that plays nothing.
function effect_name(key: string): string | undefined {
	const event = EVENT_OF_KEY.get(key)

	if (event !== undefined) return EVENTS[event].name

	return PART_OF_KEY.get(key)?.toUpperCase()
}

// The name of what a demo key does but pick a work — what it plays, or what it switches — as a served
// page's buttons say it; none for any other key.
function key_name(key: string): string | undefined {
	return SWITCH_NAMES.get(key) ?? effect_name(key)
}

// The place among the works a key picks, none for any other key; the letter in either case.
function theme_index(key: string): number | undefined {
	const index = key.length === 1 ? THEME_KEYS.indexOf(key.toLowerCase()) : -1

	return index === -1 ? undefined : index
}

const run_board_demo_keys = {
	CEILING_KEY,
	CEILING_NAME,
	DEMO_KEY,
	EVENT_OF_KEY,
	PART_OF_KEY,
	SMOOTH_KEY,
	SMOOTH_NAME,
	SOUND_KEY,
	SOUND_NAME,
	THEME_KEYS,
	effect_name,
	key_name,
	theme_index,
}

export { run_board_demo_keys }
