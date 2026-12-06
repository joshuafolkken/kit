import { run_board_sound_click } from './run-board-sound-click'
import type { Band } from './run-board-sound-filter'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_trace, type Knot, type Partial } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'

// The flux theme's sounds: new computed sounds of the kinds the time-machine scenes play at each
// board moment, never a copy of the film's own recording, sound design or score. The kinds follow the
// scenes (the moment each suits is named beside it, video id and second); every pitch, length, band
// and level is the theme's own, on one pitch family — 110 Hz, its octaves and the fifth above them —
// so the sounds sit together. Typing and the typed end are the keypad's (`run-board-sound-keypad.ts`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { SAMPLE_RATE, silence } = run_board_sound_shape
const { add_into, at_level, band_hiss, beep, rest, sample_at, sound_samples } =
	run_board_sound_voice
const { family } = run_board_sound_trace
const MS_PER_SECOND = 1000
const HALF = 0.5
const ROOT = 110
// Held: a noise held to its end, its shape given by its fades.
const HELD_MS = 60_000

const SPARK_BAND: Band = { low_hz: 2000, high_hz: 7000 }
const SPARK_MS = 8
const SPARK_DECAY_MS = 3
const RUMBLE_BAND: Band = { low_hz: 40, high_hz: 1500 }
const CRACK_BAND: Band = { low_hz: 3000, high_hz: 10_000 }
const ROLL_BAND: Band = { low_hz: 40, high_hz: 400 }
const ROAR_BAND: Band = { low_hz: 200, high_hz: 3000 }
const VENT_BAND: Band = { low_hz: 3000, high_hz: 10_000 }
const KNOCK_BAND: Band = { low_hz: 500, high_hz: 3000 }

// A crackle's spacing: the gap its sparks start at and the gap they ease to.
type Spacing = readonly [from_every_ms: number, to_every_ms: number]

// One segment's samples.
function samples_of(segment: Segment): Samples {
	return sound_samples({ peak: 1, layers: [[segment]] })
}

// `samples` faded in over `in_ms` and out over its last `out_ms`, as a new array.
function faded(samples: Samples, in_ms: number, out_ms: number): Samples {
	const fade_in = Math.max(1, (in_ms * SAMPLE_RATE) / MS_PER_SECOND)
	const fade_out = Math.max(1, (out_ms * SAMPLE_RATE) / MS_PER_SECOND)

	return samples.map(
		(value, index) => value * Math.min(1, index / fade_in, (samples.length - index) / fade_out),
	)
}

// One spark into `out` at `at.ms`, at `gain`, its noise seeded by its count.
function spark_into(
	out: Samples,
	at: { ms: number; count: number },
	gain: number,
	seed: number,
): void {
	const spark = samples_of(band_hiss(SPARK_BAND, SPARK_MS, SPARK_DECAY_MS, seed + at.count))

	add_into(out, spark, sample_at(at.ms), { gain, peak: 1, top: 1 })
}

// A crackle `ms` long: sparks whose gaps ease along `spacing`, each gap jittered by up to half, their
// level rising from `from_level` to full. Kind: the capacitor fluxing and the arcs round the car
// before a jump (FWG3Dfss3Jc 40-48 s).
function crackle(ms: number, spacing: Spacing, from_level: number, seed: number): Samples {
	const out = silence(ms)
	const random = run_board_sound_click.seeded(seed)
	const [from_every_ms, to_every_ms] = spacing
	const at = { ms: 0, count: 0 }

	while (at.ms < ms) {
		const share = at.ms / ms

		spark_into(out, at, from_level + (1 - from_level) * share, seed)
		at.ms += (from_every_ms + (to_every_ms - from_every_ms) * share) * (HALF + random())
		at.count += 1
	}

	return out
}

// The NOTICE's run-up, `ms` long: the capacitor's hum climbing two octaves under the crackle growing
// dense, and in its last `glow_ms` a whine climbing an octave — the light gathering round the car
// before it goes (FWG3Dfss3Jc 44-48 s; kind only).
function charge(ms: number, glow_ms: number): Samples {
	const hum = beep(ROOT, ms, 'triangle', { to_hz: ROOT * 4, curve: 'exponential' })
	const glow = beep(ROOT * 8, glow_ms, 'sine', { to_hz: ROOT * 16 })
	const out = sound_samples({
		peak: 1,
		layers: [
			[at_level(0.35, hum)],
			[{ samples: () => crackle(ms, [220, 25], 0.3, 88) }],
			[rest(ms - glow_ms), at_level(HALF, glow)],
		],
	})

	return faded(out, 0, 20)
}

// A boom's layers: a low sweep falling two octaves over its noise body, a bright crack on its front.
function boom(seed: number): Sound['layers'] {
	const sweep = beep(ROOT, 600, 'sine', { to_hz: ROOT / 4, decay_ms: 250, curve: 'exponential' })

	return [
		[sweep],
		[at_level(0.8, band_hiss(RUMBLE_BAND, 500, 180, seed))],
		[at_level(0.6, band_hiss(CRACK_BAND, 60, 20, seed + 1))],
	]
}

// A boom whole, as one segment at `level`.
function boom_at(level: number, seed: number): Segment {
	return at_level(level, { samples: () => sound_samples({ peak: 1, layers: boom(seed) }) })
}

// The jump: two booms in quick succession, the second the louder (FWG3Dfss3Jc 48 s, the car going).
const JUMP: Sound = {
	peak: 0.22,
	layers: [[boom_at(0.7, 1985)], [rest(140), boom_at(1, 1955)]],
}

// A re-entry bang at `peak`: one boom (FWG3Dfss3Jc 135 s, the car coming back).
function bang(peak: number): Sound {
	return { peak, layers: boom(1021) }
}

// The fire trails burning: a roar `ms` long falling away, sparks over it (FWG3Dfss3Jc 51 s).
function roar(ms: number): Sound {
	return {
		peak: 0.12,
		layers: [
			[{ samples: () => faded(samples_of(band_hiss(ROAR_BAND, ms, ms / 2, 51)), 30, ms / 3) }],
			[at_level(HALF, { samples: () => crackle(ms, [60, 160], HALF, 52) })],
		],
	}
}

// The cold vents hissing as the frozen car stands, `ms` long, at `peak` (FWG3Dfss3Jc 159 s).
function vent(ms: number, peak: number): Sound {
	const hiss = band_hiss(VENT_BAND, ms, HELD_MS, 159)

	return { peak, layers: [[{ samples: () => faded(samples_of(hiss), 120, ms * 0.6) }]] }
}

// A short square pip at `hz`, `ms` long.
function pip(hz: number, ms: number): Segment {
	return beep(hz, ms, 'square', { decay_ms: ms * 0.7 })
}

// The time circuits switching on (FWG3Dfss3Jc 218.2 s, Doc turning the handle): from the scene, its
// length and its loudness shape (`SWITCH_ON_SHAPE`) — a hit at once, a dip, a second swell, sinking to
// its end. Ours: the timbre — sines at the root's second octave with a fifth and an octave over it, a
// short bright crack on the hit.
const SWITCH_ON_SHAPE: ReadonlyArray<Knot> = [
	[0, 0],
	[20, 1],
	[100, 0.25],
	[220, 0.9],
	[700, 0.5],
	[880, 0],
]

function switch_partial(ratio: number, level: number): Partial {
	return { ratio, levels: SWITCH_ON_SHAPE.map(([ms, share]) => [ms, share * level] as const) }
}

const SWITCH_ON: Sound = {
	peak: 0.16,
	layers: [
		[
			{
				samples: () =>
					family(
						[[0, ROOT * 4]],
						[1, 1.5, 2].map((ratio) => switch_partial(ratio, 1 / ratio)),
					),
			},
		],
		[at_level(0.6, band_hiss(CRACK_BAND, 40, 15, 218))],
	],
}

// The stopwatches' alarm as Doc reads them (FWG3Dfss3Jc 189.6 s): from the scene, each beep's length
// and their spacing — two read clear, more under the talk after. Ours: the square wave and its pitch
// on the family (the root's fourth octave).
const STOPWATCH_BEEP_MS = 260
const STOPWATCH_EVERY_MS = 520
const STOPWATCH: Sound = {
	peak: 0.12,
	layers: [
		[
			pip(ROOT * 16, STOPWATCH_BEEP_MS),
			rest(STOPWATCH_EVERY_MS - STOPWATCH_BEEP_MS),
			pip(ROOT * 16, STOPWATCH_BEEP_MS),
		],
	],
}

// One key of the time circuits (FWG3Dfss3Jc 231.8 s): from the scene, a click's length. Ours: a square
// pip on the family.
const KEY: Sound = { peak: 0.07, layers: [[pip(ROOT * 8, 20)]] }

// A lightning crack at `peak`: a bright crack and a short low roll (59p0f7HydLc 117 s, the strike).
function crack(peak: number): Sound {
	return {
		peak,
		layers: [
			[band_hiss(CRACK_BAND, 30, 10, 117)],
			[rest(10), at_level(0.7, band_hiss(ROLL_BAND, 700, 300, 118))],
		],
	}
}

// A quiet scan blip: one short sine a fifth over the root's third octave, of the kind Doc's viewer
// plays in Part II (E8eTOZ46Ajg 112 s; kind only).
const SCAN: Sound = { peak: 0.08, layers: [[beep(ROOT * 12, 60, 'sine', { decay_ms: 40 })]] }

// The clock tower's hand moving on: a low knock a fifth over the root's octave, with its click
// (59p0f7HydLc 115.5 s).
const CLUNK: Sound = {
	peak: 0.085,
	layers: [
		[beep(ROOT * 3, 140, 'sine', { decay_ms: 60 })],
		[at_level(0.4, band_hiss(KNOCK_BAND, 15, 5, 104))],
	],
}

const run_board_sound_flux_film = {
	CLUNK,
	JUMP,
	KEY,
	SCAN,
	STOPWATCH,
	SWITCH_ON,
	bang,
	charge,
	crack,
	roar,
	vent,
}

export { run_board_sound_flux_film }
