import { run_board_sound_codec_spu } from './run-board-sound-codec-spu'
import type { Samples } from './run-board-sound-shape'

// The PS1 SPU's reverb unit, after the psx-spx spec ("SPU Reverb Formula"): one unit for the whole chip,
// fed by the voices' mix, running at half the chip's rate on a ring of 16-bit cells in sound RAM (its
// work area, `size` bytes up to the RAM's end). Each step it writes the same-side and different-side
// reflections (each the input plus a read cell at the wall's volume, through a one-pole filter at the
// reflection volume), sums four comb reads, passes the sum through two all-pass stages and moves the
// ring on one cell. Its registers are the 32 words the spec lists from 0x1F801DC0 (`Preset`), each
// address register in the spec's units (CELLS_PER_UNIT cells). Here in float, without the cells'
// 16-bit saturation, a mono cue fed to both sides and the two outputs averaged.

// A reverb setting: its work area in bytes and its 32 register words, in the spec's order, as hex.
interface Preset {
	size: number
	words: string
}

// The registers one side's step reads: its input volume and its addresses in cells.
interface Side {
	input: number
	same: number
	same_from: number
	diff: number
	diff_from: number
	combs: ReadonlyArray<number>
	all_passes: ReadonlyArray<number>
}

// The unit's ring, its current address, and the volumes (shares of full scale) and spans both sides use.
interface Unit {
	cells: Float64Array
	at: number
	iir: number
	wall: number
	comb_volumes: ReadonlyArray<number>
	pass_volumes: ReadonlyArray<number>
	pass_spans: ReadonlyArray<number>
}

type Registers = ReadonlyMap<string, number>

const { SPU_RATE, downsampled, resampled } = run_board_sound_codec_spu

// The registers, each at the index of its word in the spec's listing (0x1F801DC0 onward).
const NAMES = [
	'dAPF1 dAPF2 vIIR vCOMB1 vCOMB2 vCOMB3 vCOMB4 vWALL',
	'vAPF1 vAPF2 mLSAME mRSAME mLCOMB1 mRCOMB1 mLCOMB2 mRCOMB2',
	'dLSAME dRSAME mLDIFF mRDIFF mLCOMB3 mRCOMB3 mLCOMB4 mRCOMB4',
	'dLDIFF dRDIFF mLAPF1 mRAPF1 mLAPF2 mRAPF2 vLIN vRIN',
]
	.join(' ')
	.split(' ')
const COMBS = ['1', '2', '3', '4']
const PASSES = ['1', '2']
const HALF = 0.5
// The unit's rate, half the chip's.
const REVERB_RATE = SPU_RATE * HALF
const FULL_SCALE = 0x80_00
const WORD = 0x1_00_00
// An address register's unit in the ring's cells: the spec's address step over a cell's width.
const CELLS_PER_UNIT = 4
const BYTES_PER_CELL = 2
const HEX = 16
const MS_PER_SECOND = 1000

// The Studio Large setting (psx-spx "SPU Reverb Examples", the PS1 SDK's large studio mode).
const STUDIO_LARGE: Preset = {
	size: 0x6f_e0,
	words: [
		'00E3 00A9 6F60 4FA8 BCE0 4510 BEF0 A680',
		'5680 52C0 0DFB 0B58 0D09 0A3C 0BD9 0973',
		'0B59 08DA 08D9 05E9 07EC 04B0 06EF 03D2',
		'05EA 031D 031C 0238 0154 00AA 8000 8000',
	].join(' '),
}

// A volume register as a share of full scale: its word read as signed 16 bits.
function volume(registers: Registers, name: string): number {
	const value = registers.get(name) ?? 0

	return (value >= FULL_SCALE ? value - WORD : value) / FULL_SCALE
}

// An address register in cells.
function cells(registers: Registers, name: string): number {
	return (registers.get(name) ?? 0) * CELLS_PER_UNIT
}

// One side's registers (`own` `L` or `R`, `other` the opposite side).
function side_of(registers: Registers, own: string, other: string): Side {
	return {
		input: volume(registers, `v${own}IN`),
		same: cells(registers, `m${own}SAME`),
		same_from: cells(registers, `d${own}SAME`),
		diff: cells(registers, `m${own}DIFF`),
		diff_from: cells(registers, `d${other}DIFF`),
		combs: COMBS.map((comb) => cells(registers, `m${own}COMB${comb}`)),
		all_passes: PASSES.map((pass) => cells(registers, `m${own}APF${pass}`)),
	}
}

// The registers `preset` sets, by name.
function registers_of(preset: Preset): Registers {
	const words = preset.words.split(' ').map((hex) => Number.parseInt(hex, HEX))

	return new Map(NAMES.map((name, index) => [name, words[index] ?? 0]))
}

// The unit `registers` set, over a cleared work area of `size` bytes.
function unit_of(registers: Registers, size: number): Unit {
	return {
		cells: new Float64Array(size / BYTES_PER_CELL),
		at: 0,
		iir: volume(registers, 'vIIR'),
		wall: volume(registers, 'vWALL'),
		comb_volumes: COMBS.map((comb) => volume(registers, `vCOMB${comb}`)),
		pass_volumes: PASSES.map((pass) => volume(registers, `vAPF${pass}`)),
		pass_spans: PASSES.map((pass) => cells(registers, `dAPF${pass}`)),
	}
}

// The ring's index `offset` cells from the current address, wrapped.
function index_of(unit: Unit, offset: number): number {
	const { length } = unit.cells

	return (((unit.at + offset) % length) + length) % length
}

function read(unit: Unit, offset: number): number {
	return unit.cells[index_of(unit, offset)] ?? 0
}

function write(unit: Unit, offset: number, value: number): void {
	unit.cells[index_of(unit, offset)] = value
}

// A reflection: the cell at `to` from `input` and the wall's read at `from`, through the one-pole filter
// on the cell before it.
function reflected(unit: Unit, to: number, from: number, input: number): void {
	const before = read(unit, to - 1)

	write(unit, to, (input + read(unit, from) * unit.wall - before) * unit.iir + before)
}

// All-pass stage `stage` on `value`, its cell at `at`.
function all_passed(unit: Unit, value: number, at: number, stage: number): number {
	const gain = unit.pass_volumes[stage] ?? 0
	const delayed = read(unit, at - (unit.pass_spans[stage] ?? 0))
	const fed = value - gain * delayed

	write(unit, at, fed)

	return fed * gain + delayed
}

// The four comb reads at their volumes, summed.
function combed(unit: Unit, side: Side): number {
	let sum = 0

	for (const [comb, at] of side.combs.entries()) {
		sum += (unit.comb_volumes[comb] ?? 0) * read(unit, at)
	}

	return sum
}

// One side's step on `sample`: its reflections written, its combs summed and passed.
function side_step(unit: Unit, side: Side, sample: number): number {
	const input = side.input * sample

	reflected(unit, side.same, side.same_from, input)
	reflected(unit, side.diff, side.diff_from, input)

	let value = combed(unit, side)

	for (const [stage, at] of side.all_passes.entries()) value = all_passed(unit, value, at, stage)

	return value
}

// The unit of `preset` on `input` (at REVERB_RATE) and `tail` steps after it: each step the left side's,
// then the right's, both fed the input, their outputs averaged.
function wet_of(input: Samples, preset: Preset, tail: number): Samples {
	const registers = registers_of(preset)
	const unit = unit_of(registers, preset.size)
	const [left, right] = [side_of(registers, 'L', 'R'), side_of(registers, 'R', 'L')]
	const out = new Float64Array(input.length + tail)

	for (let index = 0; index < out.length; index += 1) {
		const sample = input[index] ?? 0

		out[index] = (side_step(unit, left, sample) + side_step(unit, right, sample)) * HALF
		unit.at = (unit.at + 1) % unit.cells.length
	}

	return out
}

// `dry` (at the output rate) with the unit of `preset` added at `depth` (the reverb's output volume)
// and `tail_ms` of its tail after the dry ends: the dry stepped down to REVERB_RATE, through the unit,
// back up.
function with_reverb(dry: Samples, preset: Preset, depth: number, tail_ms: number): Samples {
	const tail = Math.round((tail_ms * REVERB_RATE) / MS_PER_SECOND)
	const wet = resampled(wet_of(downsampled(dry, REVERB_RATE), preset, tail), REVERB_RATE)

	return wet.map((sample, index) => (dry[index] ?? 0) + depth * sample)
}

const run_board_sound_codec_spu_reverb = { REVERB_RATE, STUDIO_LARGE, wet_of, with_reverb }

export { run_board_sound_codec_spu_reverb }
export type { Preset }
