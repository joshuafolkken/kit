import { run_board_demo_keys } from '#scripts/run/board/run-board-demo-keys'
import { run_board_sound_codec_variant } from '#scripts/run/board/sound/run-board-sound-codec-variant'
import { run_board_sound_palettes_codec } from '#scripts/run/board/sound/run-board-sound-palettes-codec'
import { run_board_theme_run, type SoundDemo, type ThemeRun } from './run-board-theme-run'

// The codec's sound demo, entered from demo mode by `v` (`run-board-theme-keys.ts`): every sound its
// palette plays, each alone (`run-board-sound-palettes-codec.ts` → `SOUND_ORDER`), played in the slot
// picked — the sound variant in force (`run-board-sound-codec-variant.ts`). `r` `f` or Right and Left
// pick the next and the previous sound and play it at once, Up and Down the previous and the next slot,
// `1`-`3` a slot and play the sound in it at once, Space or Enter play it; `v` goes back to demo mode,
// which plays on in the slot picked last. Demo mode's play keys play its effects here as there, in the
// slot picked (`run-board-theme-keys.ts` → `sound_pressed`); nothing else of demo mode plays while it
// holds.

const { SOUND_ORDER } = run_board_sound_palettes_codec
const { VARIANT_STOPS, set_variant, variant } = run_board_sound_codec_variant
const { ARROW, SOUND_KEY } = run_board_demo_keys
const BACK_KEY = SOUND_KEY
const NEXT_KEY = 'r'
const PREVIOUS_KEY = 'f'

// The keys that step the sound picked, and the slot, by how far; the arrows as typed
// (`run-board-demo-keys.ts` → `typed_keys`).
const SOUND_STEPS: ReadonlyMap<string, number> = new Map([
	[NEXT_KEY, 1],
	[ARROW.right, 1],
	[PREVIOUS_KEY, -1],
	[ARROW.left, -1],
])
const SLOT_STEPS: ReadonlyMap<string, number> = new Map([
	[ARROW.up, -1],
	[ARROW.down, 1],
])

// A sound's own key: a private-use character no keyboard sends, past those the board marks its frames
// with (`run-board-hit-mark.ts`), so only a click on the sound's name types it
// (`run-board-demo-footer.ts` → `sound_rows`), picking that sound and playing it.
const FIRST_PICK = 0xe1_00

// The keys that play the sound picked: a slot's own, a sound step's, Space and Enter.
const PLAY_KEYS: ReadonlySet<string> = new Set([
	...VARIANT_STOPS,
	...SOUND_STEPS.keys(),
	' ',
	'\r',
	'\n',
])

// The key a click on `name` types; none for a name no sound has.
function pick_key(name: string): string | undefined {
	const at = SOUND_ORDER.indexOf(name)

	return at === -1 ? undefined : String.fromCodePoint(FIRST_PICK + at)
}

// The sound a sound's own key picks, none for any other key.
function picked_at(key: string): number | undefined {
	const at = (key.codePointAt(0) ?? FIRST_PICK) - FIRST_PICK

	return key.length === 1 && at >= 0 && at < SOUND_ORDER.length ? at : undefined
}

function is_play(key: string): boolean {
	return PLAY_KEYS.has(key) || picked_at(key) !== undefined
}

// `at` moved `by` within `length` places, round from either end.
function wrapped(at: number, by: number, length: number): number {
	return (((at + by) % length) + length) % length
}

// The sound `key` picks: its own, else the one a sound step moves to.
function sound_at(demo: SoundDemo, key: string): number {
	return picked_at(key) ?? wrapped(demo.at, SOUND_STEPS.get(key) ?? 0, SOUND_ORDER.length)
}

// The slot `by` places from `slot`, round from either end.
function stepped_slot(slot: string, by: number): string | undefined {
	return VARIANT_STOPS[wrapped(VARIANT_STOPS.indexOf(slot), by, VARIANT_STOPS.length)]
}

// The slot after `slot`: its key is what a click on the slot shown types, so the click picks it and
// plays the sound in it (`run-board-demo-footer.ts` → `sound_title`).
function next_slot(slot: string): string {
	return stepped_slot(slot, 1) ?? slot
}

// The slot a key picks: its own for `1`-`3`, the one before or after the one in force for a slot
// step; none for any other key.
function slot_of(key: string): string | undefined {
	const by = SLOT_STEPS.get(key)

	if (by === undefined) return VARIANT_STOPS.includes(key) ? key : undefined

	return stepped_slot(variant(), by)
}

// A key pressed in the sound demo: the sound or the slot it picks, `v` back to demo mode; whether it
// plays the sound picked.
function pressed(demo: SoundDemo, key: string): boolean {
	const slot = slot_of(key)

	demo.at = sound_at(demo, key)
	if (slot !== undefined) set_variant(slot)
	if (key === BACK_KEY) demo.is_on = false

	return is_play(key)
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
	NEXT_KEY,
	PREVIOUS_KEY,
	SLOTS: VARIANT_STOPS,
	SOUND_NAMES: SOUND_ORDER,
	enter,
	is_on,
	is_preparing,
	next_slot,
	pick_key,
	picked_name,
	pressed,
	waited,
}

export { run_board_theme_sound_demo }
