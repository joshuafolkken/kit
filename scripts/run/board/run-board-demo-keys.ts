import { run_board_theme_host_sample, type DemoKey } from './theme/host/run-board-theme-host-sample'
import type { PartName } from './theme/host/run-board-theme-host-types'

// Demo mode's keys on a live board (joshuafolkken/kit#8917, Issue 4-4), read by the keys that play them
// (`run-board-theme-keys.ts`) and by the footer that names them (`run-board-demo-footer.ts`): `/` enters
// and leaves it, `s` `a` `d` `w` play the demo's IDLE, PROGRESS, ROW and NOTICE, `q` and `e` the opening
// and the ending. The works' keys are `THEME_KEYS`, one per place in `run_board_theme_defs.THEME_VALUES`:
// `0` none, then `WORK_KEYS` in order. `f` switches the effects' motion between ticks off and on
// (`ThemeRun.is_smooth`), so the steps of the tick and the smooth motion compare live; `c` steps the
// frame ceiling through its stops (`run-board-demo-switches.ts`), so frame rates compare live too; `v`,
// on the codec, enters its sound demo (`run-board-theme-sound-demo.ts`), so its sounds compare by ear.
// A key is read in either case (`typed_keys`) and named in capitals (`key_label`).

const DEMO_KEY = '/'
const SMOOTH_KEY = 'f'
const SMOOTH_NAME = 'SMOOTH'
const CEILING_KEY = 'c'
const CEILING_NAME = 'FPS'
// joshuafolkken/kit#45: the works' keys, one per place among the shown works in order — kept in this
// one string, so a key is changed here alone; a work past its last key has none.
const WORK_KEYS = '123456789tyuiopghjklbnm,.'
// `0` picks no theme, the first value.
const THEME_KEYS = `0${WORK_KEYS}`
// The codec's sound demo (`run-board-theme-sound-demo.ts`): on the codec alone, and never among
// a served page's buttons, whose grid holds a keyboard row of four.
const SOUND_KEY = 'v'
const SOUND_NAME = 'SOUND'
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

// The arrows as a terminal sends them in either cursor mode, each read as one key of its own, which
// no key of demo mode plays: only the sound demo's steps read them (`run-board-theme-sound-demo.ts`).
const ARROW = { up: '↑', down: '↓', right: '→', left: '←' } as const
const ARROWS: ReadonlyArray<readonly [string, string]> = [
	['\u{1B}[A', ARROW.up],
	['\u{1B}OA', ARROW.up],
	['\u{1B}[B', ARROW.down],
	['\u{1B}OB', ARROW.down],
	['\u{1B}[C', ARROW.right],
	['\u{1B}OC', ARROW.right],
	['\u{1B}[D', ARROW.left],
	['\u{1B}OD', ARROW.left],
]

// A chunk's keys as demo mode reads them: an arrow one key, a letter in capitals or not alike, so
// Shift or Caps Lock plays what the key plays.
function typed_keys(chunk: string): string {
	let read = chunk

	for (const [arrow, key] of ARROWS) read = read.split(arrow).join(key)

	return read.toLowerCase()
}

// A key as the footers name it: in capitals (`V`, `SPACE`).
function key_label(key: string): string {
	return key.toUpperCase()
}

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

// The works that have a key, in order: those past the last key are left out.
function keyed<Value>(values: ReadonlyArray<Value>): ReadonlyArray<Value> {
	return values.slice(0, THEME_KEYS.length)
}

const run_board_demo_keys = {
	ARROW,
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
	key_label,
	key_name,
	keyed,
	theme_index,
	typed_keys,
}

export { run_board_demo_keys }
