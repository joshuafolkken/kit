import { run_board_demo_keys } from '#scripts/run/board/run-board-demo-keys'
import { run_board_demo_switches } from '#scripts/run/board/run-board-demo-switches'
import {
	run_board_keys,
	type Controls,
	type KeyInput,
	type KeyReading,
} from '#scripts/run/board/run-board-keys'
import { run_board_live_sound } from '#scripts/run/board/run-board-live-sound'
import { run_board_repaint } from '#scripts/run/board/run-board-repaint'
import type { BoardPorts } from '#scripts/run/board/run-board-state'
import { run_board_switch_mark } from '#scripts/run/board/run-board-switch-mark'
import { run_board_sound_codec_variant } from '#scripts/run/board/sound/run-board-sound-codec-variant'
import type { CueName } from '#scripts/run/board/sound/run-board-sound-cues'
import type { BoardPlayer } from '#scripts/run/board/sound/run-board-sound-desk'
import type { DemoKey } from './host/run-board-theme-host-sample'
import { run_board_theme_defs, type Theme } from './run-board-theme-defs'
import { run_board_theme_demo_held } from './run-board-theme-demo-held'
import {
	run_board_theme_run,
	type PlayingPart,
	type SoundDemo,
	type ThemeRun,
	type ThemeValue,
} from './run-board-theme-run'
import { run_board_theme_sound_demo } from './run-board-theme-sound-demo'

// The keys of a themed live board (joshuafolkken/kit#8917, Issue 4-3 and 4-4): any key skips the
// opening to the board; Ctrl-C plays the ending, and any key during it — Ctrl-C too — leaves at once;
// `/` toggles demo mode, whose footer names the work picked and its keys in place of the legend
// (`run-board-demo-footer.ts`). In demo mode `THEME_KEYS` (`0` none, then `1`-`9` `t` `y` …) pick the work, `s` `a` `d`
// `w` play IDLE, PROGRESS, ROW and NOTICE from the demo's sample texts, `q` and `e` the opening and the
// ending, `f` the effects' smoothness, `c` the frame ceiling, `v` on the codec enters its sound demo
// (`run-board-theme-sound-demo.ts`), and every other key — the folds, the sound switch — is taken by
// it. Leaving it after a switch
// keeps the new theme and saves it as `JOSH_BOARD_THEME` in `.env`, that line alone.

const { DEMO_KEY, EVENT_OF_KEY, PART_OF_KEY, SOUND_KEY, effect_name, theme_index, typed_keys } =
	run_board_demo_keys
const { VARIANT_THEME } = run_board_sound_codec_variant
const NOTICE_EVENT: DemoKey = 'n'
const NOTICE_CUE: CueName = 'alert'
const { play_part, take_keys } = run_board_theme_run
const { THEME_VALUES } = run_board_theme_defs

// The clock and pauses the keys time the ending by, where a switched theme is saved, the cue demo
// mode's NOTICE sounds, and the keys as read, whose sound switch gates a skipped opening's close.
interface ThemeKeyPorts {
	now: () => number
	sleep: (ms: number) => Promise<void>
	save: (value: ThemeValue) => void
	cue?: (name: CueName) => void
	keys?: () => KeyReading | undefined
	// Where the board's sounds are played (`run-board-sound-desk.ts`); none, this machine.
	player?: BoardPlayer | undefined
	// Told the theme shown, whether demo mode is on and the play key it last played, as a key or a pick
	// changes any (`run-board-keys.ts` → `Controls`).
	shown?: Controls['shown']
}

// The keys as read, once `read_keys` has returned them; the claim and the quitter are made before.
interface KeyHolder {
	keys: KeyReading | undefined
}

type DemoPress = (run: ThemeRun, key: string, now_ms: number) => boolean

// Who watches the board's controls told what it shows now.
function told(run: ThemeRun, ports: ThemeKeyPorts): void {
	ports.shown?.(run.value, run.demo !== undefined, run.demo?.effect, run.is_smooth)
}

// A play key played is the effect demo mode shows; a work's key leaves the effect as it was.
function played(run: ThemeRun, key: string): void {
	if (run.demo !== undefined && effect_name(key) !== undefined) run.demo.effect = key
}

// The work shown from here on, on its idle board, the switch timed to its first frame.
function show(run: ThemeRun, value: ThemeValue): void {
	run_board_switch_mark.switched(value)
	run.value = value
	run.part = undefined
	if (run.demo !== undefined) run.demo.timeline = run_board_theme_run.IDLE
}

// A work's key (`THEME_KEYS`): the work switched to, on its idle board.
function demo_value(run: ThemeRun, key: string): boolean {
	const index = theme_index(key)
	const value = index === undefined ? undefined : THEME_VALUES[index]

	if (value === undefined) return false
	show(run, value)

	return true
}

// `s` `a` `d` `w`: the demo's event started on this tick, over the lane's own row text for a ROW — on
// the tick its sound is ready, where it waits for it (`run-board-theme-demo-held.ts`).
function demo_event(run: ThemeRun, key: string, now_ms: number): boolean {
	const event = EVENT_OF_KEY.get(key)

	if (event === undefined || run.demo === undefined) return false
	const row_text = run.built?.layout.row_text ?? ''

	run_board_theme_demo_held.event(run, event, row_text, now_ms)

	return true
}

// `q` `e`: the opening or the ending from now, or from when its sound is ready.
function demo_part(run: ThemeRun, key: string, now_ms: number): boolean {
	const name = PART_OF_KEY.get(key)

	if (name === undefined) return false
	run_board_theme_demo_held.part(run, name, now_ms)

	return true
}

const DEMO_PRESSES: ReadonlyArray<DemoPress> = [demo_value, demo_event, demo_part]

// Whether a demo key did something; any other key is taken and does nothing.
function press_demo(run: ThemeRun, key: string, now_ms: number): boolean {
	return DEMO_PRESSES.some((press) => press(run, key, now_ms))
}

// The shown theme, none in no theme.
function theme_of(run: ThemeRun): Theme | undefined {
	return run.value === '' ? undefined : run.value
}

// Demo mode left: a switched theme saved, the demo's sound ended with its effect; the frame ceiling
// stays as it was stepped.
function leave(run: ThemeRun, ports: ThemeKeyPorts): void {
	const switched = run_board_theme_run.leave_demo(run)

	run_board_live_sound.hush(ports.player)
	if (switched !== undefined) ports.save(switched)
	told(run, ports)
}

// The cue a real notice sounds as it shows (`run-board-cue-decision.ts`), sounded as the demo's NOTICE
// starts — its sample is a red gate's alert — under the same sound switch; only in no theme, a theme's
// NOTICE sounding its own score instead (joshuafolkken/kit#8917).
function cued(run: ThemeRun, key: string, ports: ThemeKeyPorts): void {
	if (run.demo === undefined || run.value !== '') return
	if (EVENT_OF_KEY.get(key) === NOTICE_EVENT) ports.cue?.(NOTICE_CUE)
}

// The sound of what a demo key replaced (`before`) ended: an opening (`q`'s) it cut to the board
// skipped, closed by its last sound as the launch's is; anything else silenced.
function replaced(run: ThemeRun, before: PlayingPart | undefined, ports: ThemeKeyPorts): void {
	if (before?.name === 'opening' && run.part === undefined) {
		run_board_live_sound.skipped(ports.keys?.(), theme_of(run), ports.player)
	} else run_board_live_sound.hush(ports.player)
}

// `f`, `c`: the smoothness or the frame ceiling switched alone (`run-board-demo-switches.ts`) and who
// watches the controls told; false for any other key.
function switch_pressed(run: ThemeRun, key: string, ports: ThemeKeyPorts): boolean {
	const flip = run_board_demo_switches.switch_of(key)

	if (flip === undefined) return false
	flip(run)
	told(run, ports)

	return true
}

// What follows a demo press that did something (`key`, none for a pick by value): the board redrawn,
// the sound it replaced ended, the press's cue sounded, who watches told.
function settled(
	run: ThemeRun,
	before: PlayingPart | undefined,
	key: string,
	ports: ThemeKeyPorts,
): void {
	run_board_theme_run.switched(run)
	replaced(run, before, ports)
	cued(run, key, ports)
	told(run, ports)
}

// A key in demo mode played: the board redrawn at once, so its footer names what the key picked on the
// frame it starts on — a work or what plays on it alike; the sound of the effect it replaces ended, and
// the cue of the event it starts sounded.
function pressed(run: ThemeRun, key: string, ports: ThemeKeyPorts): void {
	if (switch_pressed(run, key, ports)) return
	const before = run.part

	if (!press_demo(run, key, ports.now())) return
	played(run, key)
	settled(run, before, key, ports)
}

// A work shown in demo mode as its key shows it — a work past the last key, which has none, alike.
function shown_in_demo(run: ThemeRun, value: ThemeValue, ports: ThemeKeyPorts): void {
	const before = run.part

	show(run, value)
	settled(run, before, '', ports)
}

// Outside demo mode: shown as demo mode's key shows it — on its idle board, the sound of what it
// replaces ended — and demo mode left at once, so the board is its live self in the work picked,
// which is saved as a switch is.
function pick_live(run: ThemeRun, value: ThemeValue, ports: ThemeKeyPorts): void {
	run_board_theme_run.enter_demo(run)
	show(run, value)
	leave(run, ports)
}

// In demo mode: switched as the work's own demo key switches it, and demo mode stays. The pick is a
// choice made, so it is saved at once, and leaving demo mode later saves it no second time.
function pick_in_demo(run: ThemeRun, value: ThemeValue, ports: ThemeKeyPorts): void {
	shown_in_demo(run, value, ports)
	const { demo } = run

	if (demo === undefined || demo.entered === value) return
	ports.save(value)
	demo.entered = value
}

// joshuafolkken/kit#9182: a work picked by its value, not by a key (a served view's menu).
function pick(run: ThemeRun, value: ThemeValue, ports: ThemeKeyPorts): void {
	if (run.demo === undefined) pick_live(run, value, ports)
	else pick_in_demo(run, value, ports)
}

// The sound demo entered by `v` on the codec: what played ended, the board redrawn at once.
function sound_entered(run: ThemeRun, ports: ThemeKeyPorts): void {
	run_board_theme_sound_demo.enter(run)
	run_board_live_sound.hush(ports.player)
	run_board_theme_run.switched(run)
	told(run, ports)
}

// The sound picked played in the slot picked, in place of any effect still waiting (latest wins);
// while it waits for the preparer the board shows the preparing mark, redrawn at once as the wait
// starts and as it ends.
function sound_played(run: ThemeRun, sound: SoundDemo, ports: ThemeKeyPorts): void {
	const name = run_board_theme_sound_demo.picked_name(sound)

	if (run.demo !== undefined) run.demo.waiting = undefined

	function waited(is_waiting: boolean): void {
		run_board_theme_sound_demo.waited(sound, is_waiting)
		run_board_theme_run.switched(run)
	}

	void run_board_live_sound.named(ports.keys?.(), name, ports.player, waited)
}

// A key in the sound demo: a play key's effect played as demo mode plays it, in the slot picked; any
// other key the sound or the slot it picks, the sound played or demo mode taken back to; the board
// redrawn at once so the footer lights what is picked.
function sound_pressed(run: ThemeRun, key: string, ports: ThemeKeyPorts): void {
	const sound = run.demo?.sound

	if (sound === undefined) return
	if (effect_name(key) !== undefined) pressed(run, key, ports)
	else if (run_board_theme_sound_demo.pressed(sound, key)) sound_played(run, sound, ports)
	run_board_theme_run.switched(run)
}

// A key in demo mode but `/`: in the sound demo its own; `v` on the codec enters it; else demo mode's.
function demo_pressed(run: ThemeRun, key: string, ports: ThemeKeyPorts): void {
	if (run_board_theme_sound_demo.is_on(run)) sound_pressed(run, key, ports)
	else if (key === SOUND_KEY && run.value === VARIANT_THEME) sound_entered(run, ports)
	else pressed(run, key, ports)
}

// Each key in demo mode, in the order typed — an arrow one key, a letter in either case
// (`run-board-demo-keys.ts` → `typed_keys`); `/` leaves demo mode, dropping the keys after it.
function demo_chunk(run: ThemeRun, chunk: string, ports: ThemeKeyPorts): void {
	for (const key of typed_keys(chunk)) {
		if (key === DEMO_KEY) {
			leave(run, ports)

			return
		}

		demo_pressed(run, key, ports)
	}
}

// Demo mode entered: the sound of what was on screen ended, and every key taken until it is left.
function enter(run: ThemeRun, holder: KeyHolder, ports: ThemeKeyPorts): void {
	run_board_theme_run.enter_demo(run)
	run_board_live_sound.hush(ports.player)
	take_keys(run, holder.keys?.intercept, (keys = '') => {
		demo_chunk(run, keys, ports)
	})
	told(run, ports)
}

// The board's keys' claim: `/` enters demo mode and takes every key after it until it leaves.
function claim_of(
	run: ThemeRun,
	holder: KeyHolder,
	ports: ThemeKeyPorts,
): (chunk: string) => boolean {
	return (chunk) => {
		if (!chunk.includes(DEMO_KEY)) return false
		enter(run, holder, ports)

		return true
	}
}

// joshuafolkken/kit#9182: demo mode entered or left by other than its key (a served view's menu), as
// the key does either.
function toggle(run: ThemeRun, holder: KeyHolder, ports: ThemeKeyPorts): void {
	if (run.demo === undefined) enter(run, holder, ports)
	else leave(run, ports)
}

// The board's controls handed what works it: a theme picked, demo mode toggled, the frame ceiling
// stepped as its demo key steps it, in demo mode or out of it — redrawn at once, the controls told.
function controlled(
	run: ThemeRun,
	{ holder, ports }: { holder: KeyHolder; ports: ThemeKeyPorts },
	controls: Controls = {},
): void {
	controls.theme?.((value) => {
		pick(run, value, ports)
	})
	controls.demo?.(() => {
		toggle(run, holder, ports)
	})
	controls.ceiling?.(() => {
		switch_pressed(run, run_board_demo_keys.CEILING_KEY, ports)
	})
}

// The launch's opening skipped by any key: its sound cut and closed by its last sound, as the board
// shows. One playing through ends by `end_part`, which gives the keys back, so it never closes twice.
function skip_opening(run: ThemeRun, holder: KeyHolder, player?: BoardPlayer): void {
	if (run.part?.name !== 'opening') return
	take_keys(run, holder.keys?.intercept, () => {
		run_board_theme_run.end_part(run)
		run_board_live_sound.skipped(holder.keys, theme_of(run), player)
	})
}

// `interrupt` called once, however many paths reach it.
function once(interrupt: () => void): () => void {
	let has_run = false

	return () => {
		if (has_run) return
		has_run = true
		interrupt()
	}
}

// What the ending is played with, and whether it has started — by Ctrl-C or by a stop.
interface Ending {
	run: ThemeRun
	holder: KeyHolder
	ports: ThemeKeyPorts
	quitting: { is_quitting: boolean }
}

// The ending played to its end, then `done`; a key calls `on_key` — `done` sooner, unless told
// otherwise. None to play calls `done` at once.
async function play_ending(
	{ run, holder, ports }: Ending,
	done: () => void,
	on_key: () => void = done,
): Promise<void> {
	const ending_ms = run_board_theme_run.part_ms(run, 'ending')

	if (ending_ms > 0) {
		take_keys(run, holder.keys?.intercept, on_key)
		// Its sound the store lacks waits for the preparer, bounded as the board leaves.
		await run_board_theme_run.play_leaving(run, ending_ms, ports)
		await ports.sleep(ending_ms)
	}

	done()
}

function held(): void {
	// a stopped board's ending holds its last frame, and no key leaves it
}

// joshuafolkken/kit#9182: the board stopped without leaving — its ending played and held, the keys it
// takes leaving nothing, `ended` told once its last frame holds; an ending Ctrl-C started plays on as
// it was. False where none plays.
function stop(ending: Ending, ended: () => void): boolean {
	const { run, quitting } = ending

	if (run_board_theme_run.part_ms(run, 'ending') <= 0) return false
	if (!quitting.is_quitting) void play_ending(ending, ended, held)
	quitting.is_quitting = true

	return true
}

// The stopped board started anew: its opening played, any key skipping it, Ctrl-C quitting again.
function again({ run, holder, ports, quitting }: Ending): void {
	quitting.is_quitting = false
	play_part(run, 'opening', ports.now())
	skip_opening(run, holder, ports.player)
}

// The board's stop handed to its controls, for a page whose server stops.
function stop_switch_of(input: KeyInput, ending: Ending): void {
	input.controls?.stop?.({
		stop: (ended) => stop(ending, ended),
		again: () => {
			again(ending)
		},
	})
}

// The keyboard with Ctrl-C's first press playing the ending; a second leaves at once, and the board
// leaves once however many paths reach it.
function ending_input(
	input: KeyInput | undefined,
	run: ThemeRun,
	holder: KeyHolder,
	ports: ThemeKeyPorts,
): KeyInput | undefined {
	if (input === undefined) return undefined
	const done = once(input.interrupt)
	const ending: Ending = { run, holder, ports, quitting: { is_quitting: false } }

	stop_switch_of(input, ending)

	return {
		...input,
		interrupt: () => {
			const is_first = !ending.quitting.is_quitting

			ending.quitting.is_quitting = true
			if (is_first) void play_ending(ending, done)
			else done()
		},
	}
}

function unsaved(): void {
	// a board whose keyboard keeps no theme starts the next launch in the theme it was given
}

// The keys' cue, under the sound switch; read once the keys are, as a demo key is pressed.
function keys_cue(holder: KeyHolder): (name: CueName) => void {
	return (name) => {
		holder.keys?.cue?.(name)
	}
}

type ThemePorts = Pick<
	BoardPorts,
	'keys' | 'cue' | 'typing_sound' | 'now' | 'sleep' | 'player' | 'scroll'
>

// Where a switched theme is saved: the keyboard's store — a terminal's writes `.env`
// (`run-board-theme-environment.ts`), a browser's its own storage; a board with no store keeps none.
function store_save(ports: ThemePorts): (value: ThemeValue) => void {
	return ports.keys?.store?.save_theme ?? unsaved
}

// The board's clock, pauses and player, with the keys' own cue and reading and who is told the theme
// shown.
function key_ports_of(ports: ThemePorts, holder: KeyHolder): Omit<ThemeKeyPorts, 'save'> {
	const shown = ports.keys?.controls?.shown

	return { ...ports, cue: keys_cue(holder), keys: () => holder.keys, shown }
}

// A theme run's keys read off the board's keyboard: the opening skipped by a key, Ctrl-C's ending and
// demo mode. Nothing is gated, as the ending is the theme layer's own frames; no last frame is kept for
// an exit wipe. A switched theme is saved where the keyboard's store keeps one (joshuafolkken/kit#9182),
// else in `.env`.
function read_theme_keys<Ports extends ThemePorts>(
	ports: Ports,
	run: ThemeRun,
	save: (value: ThemeValue) => void = store_save(ports),
): { keys: KeyReading; drawn: Ports; last: { text: string | undefined } } {
	const holder: KeyHolder = { keys: undefined }
	const key_ports = { ...key_ports_of(ports, holder), save }

	controlled(run, { holder, ports: key_ports }, ports.keys?.controls)
	const input = ending_input(ports.keys, run, holder, key_ports)

	holder.keys = run_board_keys.read_keys(input, {
		cue: ports.cue,
		trill: ports.typing_sound,
		scroll: ports.scroll,
		claim: claim_of(run, holder, key_ports),
		redraw: () => {
			run_board_repaint.request(run.repaint)
		},
	})
	skip_opening(run, holder, ports.player)

	return { keys: holder.keys, drawn: ports, last: { text: undefined } }
}

const run_board_theme_keys = {
	claim_of,
	ending_input,
	read_theme_keys,
	skip_opening,
}

export { run_board_theme_keys }
export type { KeyHolder, ThemeKeyPorts }
