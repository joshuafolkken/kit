import {
	run_board_sound_palettes_rk800_lines,
	type Line,
} from './run-board-sound-palettes-rk800-lines'

// The held lines under the wall scene, as measured (video v9C24l-zNEs, 197.5 s on; the user's
// decision, 2026-11-29): a low chord and a held line near 700 Hz, each a line of
// `run-board-sound-palettes-rk800-lines.ts`. The user's judgement (2026-11-29): a sound effect, not a
// tune — it stays as measured, unarranged (`.claude-theme/skills/board-theme-author/theme-sound.md` →
// "The original's sound").
//
// Measured on a 0.37 s window at half-second steps (the 700 Hz line at quarter-second steps); a
// level is the line's own dB at that second. The chord is not one held chord: its notes come and
// go, and it changes after the shatter (140 and 152 Hz give way to 128 Hz). No pitch moves beyond
// the measurement's own error (2.7 Hz); a line's pitch is its mean.
//
// Unconfirmed, and left out: the lines under the crashes (209–211 s, 213–215 s) and under the
// shatter and the colour returning (218.3–220.3 s), where the wall's own low end covers it — a line
// runs straight across those; a third chord note near 216 Hz past 208 s, which shares its pitch
// with the crashes' own 215 Hz; a 185 Hz note under the shatter; the instrument's overtones (each
// line is one sine).

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { OFF, held } = run_board_sound_palettes_rk800_lines

// The chord's root: in from a second after the freeze, gone before the wall cuts in, back before
// the stutter, and struck hard five seconds after the shatter (223.5 s).
const ROOT: Line = {
	hz: 56,
	points: [
		[198, OFF],
		[199, -33.1],
		[200, -33.8],
		[201, -34.8],
		[202, -44.5],
		[203, -42.2],
		[205, -25.3],
		[207, -25.1],
		[208, -36.5],
		[208.5, -42.6],
		[211.5, -36.8],
		[212.5, -38.7],
		[213, -40.6],
		[215.5, -31.9],
		[216, -39.6],
		[217, -33.2],
		[218, -31.2],
		[220.5, -37.6],
		[221, -41.7],
		[222, -40.7],
		[222.5, -33.8],
		[223, -34.2],
		[223.5, -23.2],
		[224, -26.5],
	],
}

const FIFTH: Line = {
	hz: 140,
	points: [
		[198, OFF],
		[198.5, -41.5],
		[199.5, -33.3],
		[200, -38.6],
		[201, -43.8],
		[202, -42],
		[203, -40.7],
		[205, -36.6],
		[207, -34.4],
		[208, -44.1],
		[210, -38.6],
		[212, -39.9],
		[213, -43.3],
		[215, -37.5],
		[216.5, -45.9],
		[217, -39],
		[217.5, -38.9],
		[218, -43.2],
		[220.5, -41.7],
		[221.5, -42.7],
		[222, -48.8],
		[223, -45.8],
		[223.5, -35.3],
		[224, -36.4],
	],
}

// 152 Hz: twice only, before the stutter and under the cracks.
const UPPER: Line = {
	hz: 152,
	points: [
		[204.5, OFF],
		[205, -40.7],
		[205.5, -34.7],
		[206, -28.7],
		[206.5, -31],
		[207, -37.2],
		[207.5, -32.6],
		[208, -37],
		[208.5, -43.4],
		[209.5, OFF],
		[214.5, OFF],
		[215, -43.2],
		[215.5, -37],
		[216.5, -36.6],
		[217, -35.3],
		[218, -38.1],
		[218.5, -37],
		[219, OFF],
	],
}

// 128 Hz: struck after the colour has returned (220.4 s), dying, struck again.
const AFTER: Line = {
	hz: 128,
	points: [
		[220, OFF],
		[220.5, -26],
		[221, -28.9],
		[221.5, -31.9],
		[222, -34.7],
		[222.5, -30.6],
		[223, -36.8],
		[223.5, -35],
		[224, -36],
	],
}

// The chord's third note, near 216 Hz, where it stands clear of the crashes.
const THIRD: Line = {
	hz: 216,
	points: [
		[202, OFF],
		[202.5, -36.7],
		[203, OFF],
		[204.5, OFF],
		[205, -38.5],
		[205.5, -39.4],
		[206, -44.4],
		[206.5, -41.2],
		[207, -42.2],
		[208, OFF],
	],
}

// The held line near 700 Hz (706–711 Hz measured): in under the cracks, at its loudest a second
// before the shatter, on through it and gone four seconds after.
const HIGH: Line = {
	hz: 708,
	points: [
		[215, OFF],
		[215.25, -56],
		[216, -48.1],
		[216.5, -47.4],
		[217, -43.4],
		[217.25, -42.8],
		[217.5, -43.9],
		[217.75, -48.4],
		[218, -51.3],
		[218.75, -46.3],
		[219, -46.6],
		[219.25, -51.9],
		[219.5, -44.8],
		[219.75, -43.8],
		[220, -46],
		[220.25, -53.8],
		[221, -56.5],
		[221.5, -65.4],
		[222, OFF],
	],
}

const LINES = [ROOT, FIFTH, UPPER, AFTER, THIRD, HIGH]

// The scene's held lines for a NOTICE `ms` long, the shatter's loudest at `full`.
function bed(ms: number, full: number): ReturnType<typeof held> {
	return held(LINES, ms, full)
}

const run_board_sound_palettes_rk800_bed = { LINES, bed }

export { run_board_sound_palettes_rk800_bed }
