import { run_board_sound_codec_variant } from '#scripts/run/board/sound/run-board-sound-codec-variant'
import { run_board_sound_palettes_codec } from '#scripts/run/board/sound/run-board-sound-palettes-codec'
import { run_board_theme_run, type SoundDemo, type ThemeRun } from './run-board-theme-run'

// The codec's sound demo, entered from demo mode by `r` (`run-board-theme-keys.ts`): every sound its
// palette plays, each alone (`run-board-sound-palettes-codec.ts` → `SOUND_ORDER`), played in the slot
// picked — the sound variant in force (`run-board-sound-codec-variant.ts`). `a` `d` or Left and Right
// pick the previous and the next sound, `w` `s` or Up and Down the previous and the next slot, `1`-`3`
// a slot and play the sound in it at once, Space or Enter play it; `r` goes back to demo mode, which
// plays on in the slot picked last. While it holds, demo mode plays nothing of its own: only a key
// sounds.

const { SOUND_ORDER } = run_board_sound_palettes_codec
const { VARIANT_STOPS, set_variant, variant } = run_board_sound_codec_variant
const BACK_KEY = 'r'
// The arrows as a terminal sends them in either cursor mode, each read as its letter.
const ARROWS: ReadonlyArray<readonly [string, string]> = [
	['\u{1B}[A', 'w'],
	['\u{1B}OA', 'w'],
	['\u{1B}[B', 's'],
	['\u{1B}OB', 's'],
	['\u{1B}[C', 'd'],
	['\u{1B}OC', 'd'],
	['\u{1B}[D', 'a'],
	['\u{1B}OD', 'a'],
]

// The keys that step the sound picked, and the slot, by how far.
const SOUND_STEPS: ReadonlyMap<string, number> = new Map([
	['a', -1],
	['d', 1],
])
const SLOT_STEPS: ReadonlyMap<string, number> = new Map([
	['w', -1],
	['s', 1],
])

// The keys that play the sound picked: a slot's own, Space and Enter.
const PLAY_KEYS: ReadonlySet<string> = new Set([...VARIANT_STOPS, ' ', '\r', '\n'])

// `at` moved `by` within `length` places, round from either end.
function wrapped(at: number, by: number, length: number): number {
	return (((at + by) % length) + length) % length
}

// The slot a key picks: its own for `1`-`3`, the one before or after the one in force for a slot
// step; none for any other key.
function slot_of(key: string): string | undefined {
	const by = SLOT_STEPS.get(key)

	if (by === undefined) return VARIANT_STOPS.includes(key) ? key : undefined

	return VARIANT_STOPS[wrapped(VARIANT_STOPS.indexOf(variant()), by, VARIANT_STOPS.length)]
}

// A chunk's keys, an arrow read as its letter, in capitals or not alike.
function keys_of(chunk: string): string {
	let read = chunk

	for (const [arrow, letter] of ARROWS) read = read.split(arrow).join(letter)

	return read.toLowerCase()
}

// A key pressed in the sound demo: the sound or the slot it picks, `r` back to demo mode; whether it
// plays the sound picked.
function pressed(demo: SoundDemo, key: string): boolean {
	const slot = slot_of(key)

	demo.at = wrapped(demo.at, SOUND_STEPS.get(key) ?? 0, SOUND_ORDER.length)
	if (slot !== undefined) set_variant(slot)
	if (key === BACK_KEY) demo.is_on = false

	return PLAY_KEYS.has(key)
}

// Whether the run is in the sound demo.
function is_on(run: ThemeRun): boolean {
	return run.demo?.sound?.is_on === true
}

// The sound demo entered from demo mode: its event or part ended, so nothing plays but what a key
// plays; the sound picked last time picked again.
function enter(run: ThemeRun): void {
	const { demo } = run

	if (demo === undefined) return
	demo.sound = { is_on: true, at: demo.sound?.at ?? 0 }
	demo.timeline = run_board_theme_run.IDLE
	demo.waiting = undefined
	demo.effect = undefined
	run.part = undefined
}

// The name of the sound picked.
function picked_name(demo: SoundDemo): string {
	return SOUND_ORDER[demo.at] ?? ''
}

// A play started or ended waiting for the preparer to make its sound.
function waited(demo: SoundDemo, is_waiting: boolean): void {
	demo.waits = (demo.waits ?? 0) + (is_waiting ? 1 : -1)
}

// Whether a play in the sound demo waits for its sound: the board shows the preparing mark meanwhile
// (`run-board-theme-held.ts` → `is_holding`); a sound the store holds plays at once, with no mark.
function is_preparing(run: ThemeRun): boolean {
	return (run.demo?.sound?.waits ?? 0) > 0
}

const run_board_theme_sound_demo = {
	BACK_KEY,
	SLOTS: VARIANT_STOPS,
	SOUND_NAMES: SOUND_ORDER,
	enter,
	is_on,
	is_preparing,
	keys_of,
	picked_name,
	pressed,
	waited,
}

export { run_board_theme_sound_demo }
