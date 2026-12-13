import type { Note } from './run-board-sound-codec-console'
import type { ChipNote } from './run-board-sound-codec-spu'
import type { Spectrum } from './run-board-sound-flux-body'
import type { Knot } from './run-board-sound-trace'

// The codec's BANG cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

// The game over's shot on the SPU (yuPnTSSbXBw 0.71-3.42 s, the shot alone): five one-shot ADPCM noise
// samples, each a span of the clip on that span's own envelope, as the higher spans die away sooner —
// its body (20-500 Hz, fine bands for the clip's 250-300 Hz hump), 0.5-2 kHz, 2-4 kHz, 4-6 kHz (all at
// 22.05 kHz) and its top (6-16 kHz, at 44.1 kHz); over them the clip's 9.5 kHz ring, a looped sine, its
// three bursts and its faint hold. Keyed on as a step, as the clip's shot starts. Read in scratch bang
// `fit.ts` (2026-12-10): band levels over the clip's loud span, each set from its render and corrected
// once; envelopes the clip's band levels window by window, smoothed past the attack, knotted wherever a
// straight line misses; each note's level from its render. The band edges at order 16, so no span
// spills into the next one's as it dies away.
const BANG_ORDER = 16

// A shot's noise note at `rate`, its `spectrum` on `envelope`.
function bang_noise(
	rate: number,
	seed: number,
	spectrum: Spectrum,
	envelope: ReadonlyArray<Knot>,
): Note {
	return {
		instrument: {
			rate,
			pitch: 0,
			harmonics: [],
			grain: { spectrum, level: 1, seed, order: BANG_ORDER },
		},
		length: envelope.at(-1)?.[0] ?? 0,
		gain: 1,
		envelope,
	}
}

const BANG_LOW_NOTE = bang_noise(
	22_050,
	7,
	[
		[20, 100, -15.7],
		[100, 150, -4.7],
		[150, 200, -4.7],
		[200, 250, -2.8],
		[250, 300, 0],
		[300, 350, -2.1],
		[350, 400, -2.5],
		[400, 500, -4.8],
	],
	[
		[0, 0],
		[1, 0.222],
		[35, 0.175],
		[105, 0.247],
		[125, 0.169],
		[155, 0.239],
		[225, 0.165],
		[285, 0.132],
		[305, 0.0973],
		[335, 0.105],
		[355, 0.076],
		[385, 0.124],
		[415, 0.0988],
		[465, 0.14],
		[545, 0.113],
		[655, 0.0974],
		[735, 0.0602],
		[835, 0.0684],
		[945, 0.0522],
		[965, 0.0433],
		[1015, 0.0469],
		[1485, 0.0188],
		[1905, 0.00879],
		[2315, 0.00305],
		[2535, 0.00142],
		[2695, 0.00104],
		[2700, 0],
	],
)
const BANG_LOW_MID_NOTE = bang_noise(
	22_050,
	17,
	[
		[500, 700, 0],
		[700, 1000, -6.9],
		[1000, 1500, -8.1],
		[1500, 2000, -9.1],
	],
	[
		[0, 0],
		[1, 0.207],
		[25, 0.272],
		[75, 0.223],
		[245, 0.141],
		[355, 0.0807],
		[385, 0.12],
		[455, 0.104],
		[495, 0.0946],
		[765, 0.0511],
		[825, 0.0483],
		[1135, 0.0247],
		[1265, 0.0219],
		[1485, 0.0133],
		[1925, 0.00556],
		[2275, 0.00185],
		[2465, 0.00112],
		[2665, 0.00056],
		[2695, 0.000555],
		[2700, 0],
	],
)
const BANG_MID_NOTE = bang_noise(
	22_050,
	57,
	[
		[2000, 2500, 0],
		[2500, 3000, -1.8],
		[3000, 4000, -2.4],
	],
	[
		[0, 0],
		[1, 0.174],
		[165, 0.116],
		[355, 0.045],
		[425, 0.0691],
		[505, 0.0549],
		[595, 0.052],
		[735, 0.0294],
		[825, 0.0316],
		[965, 0.0259],
		[1075, 0.0136],
		[1155, 0.0202],
		[1275, 0.0147],
		[1445, 0.00813],
		[1715, 0.00536],
		[1825, 0.00379],
		[2085, 0.00229],
		[2285, 0.000899],
		[2695, 0.000269],
		[2700, 0],
	],
)
const BANG_UPPER_MID_NOTE = bang_noise(
	22_050,
	67,
	[
		[4000, 5000, 0],
		[5000, 6000, -3],
	],
	[
		[0, 0],
		[1, 0.155],
		[65, 0.122],
		[125, 0.123],
		[225, 0.0635],
		[275, 0.0346],
		[345, 0.0208],
		[385, 0.049],
		[515, 0.029],
		[675, 0.0132],
		[705, 0.0116],
		[755, 0.0265],
		[855, 0.0162],
		[955, 0.013],
		[1065, 0.00532],
		[1115, 0.0124],
		[1225, 0.00773],
		[1385, 0.00432],
		[1415, 0.00319],
		[1515, 0.00513],
		[1785, 0.00153],
		[1875, 0.0024],
		[1985, 0.0017],
		[2195, 0.000445],
		[2485, 0.000156],
		[2695, 0.00009],
		[2700, 0],
	],
)
const BANG_TOP_NOTE = bang_noise(
	44_100,
	107,
	[
		[6000, 7000, 0],
		[7000, 8000, -4.8],
		[8000, 9000, -8.4],
		[9000, 10_000, -10.2],
		[10_000, 11_000, -14.3],
		[11_000, 12_000, -16],
		[12_000, 14_000, -22.6],
		[14_000, 16_000, -29.5],
	],
	[
		[0, 0],
		[1, 0.102],
		[195, 0.0307],
		[225, 0.0267],
		[245, 0.0157],
		[305, 0.00963],
		[325, 0.0308],
		[345, 0.0247],
		[355, 0.0123],
		[385, 0.0168],
		[465, 0.0104],
		[555, 0.00844],
		[585, 0.00965],
		[595, 0.00664],
		[705, 0.00296],
		[715, 0.00395],
		[735, 0.00719],
		[765, 0.0086],
		[835, 0.00466],
		[1065, 0.00124],
		[1075, 0.00143],
		[1105, 0.00379],
		[1135, 0.00383],
		[1225, 0.0021],
		[1415, 0.000727],
		[1475, 0.00153],
		[1555, 0.00124],
		[1685, 0.000631],
		[1785, 0.000357],
		[1845, 0.000713],
		[1935, 0.000524],
		[2195, 0.000104],
		[2695, 0.0000567],
		[2700, 0],
	],
)
// The ring: one 44.1 kHz sine looped over BANG_RING_LOOP blocks, its pitch the clip's median.
const BANG_RING_LOOP = 100
// One nudge after the fit: the fitted bursts stood over the clip's, so the whole ring is scaled down.
const BANG_RING_NUDGE = 0.6
const BANG_RING_ENVELOPE: ReadonlyArray<Knot> = [
	[0, 0],
	[305, 0],
	[315, 0.0153],
	[325, 0.0435],
	[345, 0.0553],
	[365, 0.029],
	[375, 0.00396],
	[385, 0.000668],
	[405, 0.000384],
	[475, 0.0003],
	[515, 0.000673],
	[545, 0.000509],
	[555, 0.00163],
	[565, 0.00908],
	[585, 0.0148],
	[625, 0.00224],
	[635, 0.000566],
	[675, 0.000474],
	[745, 0.000372],
	[765, 0.00532],
	[805, 0.00539],
	[835, 0.000279],
	[865, 0.000112],
	[995, 0.000102],
	[1095, 0.0000972],
	[1500, 0],
]
const BANG_RING_NOTE: Note = {
	instrument: { rate: 44_100, pitch: 9510, harmonics: [[1, 1]] },
	length: 1500,
	gain: BANG_RING_NUDGE,
	envelope: BANG_RING_ENVELOPE,
}
// The shot with less data (the user's experiment, adopted 2026-12-10): each of the shot's noise spans
// (its notes as fitted at 44.1 kHz) stored at the lowest rate its top edge needs, the edge well under
// its half rate; every span but the body a loop of about 0.4 s (`run-board-sound-codec-spu.ts` →
// `grain_looped`, periodic by construction), each of its own length so no two loops line up, the decay
// still each note's envelope; the body one-shot. Per span: its note, its rate, its loop in blocks (0
// one-shot) and its level against the spans one-shot at 44.1 kHz, read once from the render (a scratch
// fit, 2026-12-10).
const SMALL_BANG_SPANS: ReadonlyArray<
	readonly [note: Note, rate: number, blocks: number, gain: number]
> = [
	[BANG_LOW_NOTE, 2000, 0, 1],
	[BANG_LOW_MID_NOTE, 8000, 114, 0.849],
	[BANG_MID_NOTE, 11_025, 165, 1.103],
	[BANG_UPPER_MID_NOTE, 16_000, 217, 1],
	[BANG_TOP_NOTE, 44_100, 646, 0.858],
]
const SMALL_BANG_CHIP: ReadonlyArray<ChipNote> = [
	...SMALL_BANG_SPANS.map(([note, rate, blocks, gain]) => ({
		note: { ...note, instrument: { ...note.instrument, rate }, gain },
		blocks,
	})),
	{ note: BANG_RING_NOTE, blocks: BANG_RING_LOOP },
]

const run_board_sound_codec_cue_bang = { SMALL_BANG_CHIP }

export { run_board_sound_codec_cue_bang }
