import { describe, expect, it } from 'vitest'
import { run_board_sound_skynet_film, type Stretch } from './run-board-sound-skynet-film'
import { run_board_sound_skynet_fixture } from './run-board-sound-skynet-fixture'
import { run_board_sound_voice } from './run-board-sound-voice'

// The skynet theme's shared film sounds: the typing tick and the MATCH from T2's bar scene, and the
// reboot's noise bursts. Computed in memory; nothing is written or played.

const { FIRST_BURST, HELD_MS, LETTER, LETTER_MS, REBOOT_BAND, TYPED_END, reboot_burst } =
	run_board_sound_skynet_film
const { ms_of_sound, runs_of } = run_board_sound_skynet_fixture

describe('run_board_sound_skynet_film.LETTER', () => {
	it('ticks a letter as long as the board’s letter, its low partial ringing to the next', () => {
		expect(LETTER_MS).toBe(50)
		expect(ms_of_sound(LETTER)).toBe(LETTER_MS)
		expect(LETTER.layers).toHaveLength(2)
		expect(LETTER.peak).toBe(0.12)
	})
})

describe('run_board_sound_skynet_film.TYPED_END', () => {
	it('sounds its body `END_LEAD_MS` into its high part, a 1095 Hz tone with an 818 Hz partial', () => {
		const [body, low] = TYPED_END.layers

		expect(body).toStrictEqual([{ rest: 77 }, { tone: { hz: 1095, ms: 41, wave: 'sine' } }])
		expect(low?.[0]).toStrictEqual({ rest: 77 })
	})

	it('lasts its high part’s length, at the typed end’s level', () => {
		expect(ms_of_sound(TYPED_END)).toBe(250)
		expect(TYPED_END.peak).toBe(0.09)
	})
})

describe('run_board_sound_skynet_film.reboot_burst', () => {
	const stretches: ReadonlyArray<Stretch> = [
		[40, 1, HELD_MS],
		[30, 0, HELD_MS],
		[20, 0.5, HELD_MS],
	]

	it('lays its stretches one after another at its peak, a level of 0 a gap', () => {
		const burst = reboot_burst(stretches, 1, 0.07)
		const runs = runs_of(run_board_sound_voice.sound_samples(burst))

		expect(burst.peak).toBe(0.07)
		expect(ms_of_sound(burst)).toBe(90)
		expect(runs.map(({ at_ms }) => Math.round(at_ms))).toStrictEqual([0, 70])
		expect(burst.layers[0]?.[1]).toStrictEqual({ rest: 30 })
	})

	it('holds a burst to the reboot’s combed band by default and to another where given', () => {
		const { sound_samples } = run_board_sound_voice
		const other = { low_hz: 3000, high_hz: 11_000 }
		const held = sound_samples(reboot_burst(stretches, 1, 1))

		expect(REBOOT_BAND).toStrictEqual({
			low_hz: 1500,
			high_hz: 9000,
			peak: { hz: 5500, q: 2 },
			comb_hz: 717,
		})
		expect(sound_samples(reboot_burst(stretches, 1, 1, REBOOT_BAND))).toStrictEqual(held)
		expect(sound_samples(reboot_burst(stretches, 1, 1, other))).not.toStrictEqual(held)
	})

	it('plays the first burst as the picture comes on: near its top, then half and dying away', () => {
		expect(FIRST_BURST).toStrictEqual([
			[105, 1, 300],
			[205, 0.5, 120],
		])
		expect(ms_of_sound(reboot_burst(FIRST_BURST, 1, 1))).toBe(310)
	})
})
