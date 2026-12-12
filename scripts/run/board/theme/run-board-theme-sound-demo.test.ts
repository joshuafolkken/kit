import { run_board_sound_codec_variant } from '#scripts/run/board/sound/run-board-sound-codec-variant'
import { afterEach, describe, expect, it } from 'vitest'
import { run_board_theme_run, type SoundDemo, type ThemeRun } from './run-board-theme-run'
import { run_board_theme_sound_demo } from './run-board-theme-sound-demo'

// The codec's sound demo: entered from demo mode, its keys pick a sound and a slot and play it, the
// back key leaves it.

const { BACK_KEY, NEXT_KEY, PREVIOUS_KEY, SLOTS, SOUND_NAMES } = run_board_theme_sound_demo
const { enter, is_on, is_preparing, next_slot, pick_key, picked_name, pressed, waited } =
	run_board_theme_sound_demo
const { FIRST_VARIANT, set_variant, variant } = run_board_sound_codec_variant

afterEach(() => {
	set_variant(FIRST_VARIANT)
})

// A codec run in demo mode, its sound demo entered.
function sound_run(): ThemeRun {
	const run = run_board_theme_run.run_of('codec', () => undefined)

	run_board_theme_run.enter_demo(run)
	enter(run)

	return run
}

function demo_of(run: ThemeRun): SoundDemo {
	const sound = run.demo?.sound

	if (sound === undefined) throw new Error('no sound demo')

	return sound
}

describe('run_board_theme_sound_demo enter', () => {
	it('enters from demo mode on the first sound, nothing playing', () => {
		const run = sound_run()

		expect(is_on(run)).toBe(true)
		expect(picked_name(demo_of(run))).toBe(SOUND_NAMES[0])
		expect(run.part).toBeUndefined()
	})

	it('enters nothing outside demo mode', () => {
		const run = run_board_theme_run.run_of('codec', () => undefined)

		enter(run)

		expect(is_on(run)).toBe(false)
	})
})

describe('run_board_theme_sound_demo pressed', () => {
	it('steps the sound picked round either end, playing it', () => {
		const demo = demo_of(sound_run())

		expect(pressed(demo, PREVIOUS_KEY)).toBe(true)
		expect(picked_name(demo)).toBe(SOUND_NAMES.at(-1))
		expect(pressed(demo, NEXT_KEY)).toBe(true)
		expect(picked_name(demo)).toBe(SOUND_NAMES[0])
	})

	it('picks a sound by its own key and a slot by its digit, playing it', () => {
		const demo = demo_of(sound_run())
		const last = SOUND_NAMES.at(-1) ?? ''

		expect(pressed(demo, pick_key(last) ?? '')).toBe(true)
		expect(picked_name(demo)).toBe(last)
		expect(pressed(demo, '3')).toBe(true)
		expect(variant()).toBe('3')
	})

	it('leaves on the back key, the slot picked kept', () => {
		const run = sound_run()

		pressed(demo_of(run), '2')

		expect(pressed(demo_of(run), BACK_KEY)).toBe(false)
		expect(is_on(run)).toBe(false)
		expect(variant()).toBe('2')
	})

	it('has no key for a name no sound has', () => {
		expect(pick_key('NONE')).toBeUndefined()
	})
})

describe('run_board_theme_sound_demo slots and waits', () => {
	it('steps the slot round from the last to the first', () => {
		expect(SLOTS.map((slot) => next_slot(slot))).toStrictEqual([...SLOTS.slice(1), SLOTS[0]])
	})

	it('shows the preparing mark while a play waits for its sound', () => {
		const run = sound_run()

		waited(demo_of(run), true)
		expect(is_preparing(run)).toBe(true)
		waited(demo_of(run), false)
		expect(is_preparing(run)).toBe(false)
	})
})
