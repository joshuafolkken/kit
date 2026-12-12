import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'
import { run_board_sound_palettes_codec } from './run-board-sound-palettes-codec'
import type { Palette } from './run-board-sound-score'
import { run_board_sound_voice } from './run-board-sound-voice'

// Every codec sound in every sound set (SOUND 1–3), pinned by its rendered samples' and its peak's
// hashes: a change to one cue's instruments leaves every other sound as it was
// (`theme-sound-check.md` → "Slots and approval").

const { CODEC, CODEC_VARIANTS, SOUND_ORDER } = run_board_sound_palettes_codec
const { VARIANT_STOPS, within } = run_board_sound_codec_variant
const HASH_LENGTH = 16

function hash_of(bytes: Uint8Array): string {
	return createHash('sha256').update(bytes).digest('hex').slice(0, HASH_LENGTH)
}

function palette_of(slot: string): Palette {
	return slot === VARIANT_STOPS[0] ? CODEC : (CODEC_VARIANTS[slot] ?? CODEC)
}

function sound_hash(slot: string, name: string): string {
	return within(slot, function rendered(): string {
		const sound = palette_of(slot).sounds?.get(name)?.() ?? { peak: 0, layers: [] }
		const samples = run_board_sound_voice.sound_samples(sound)
		const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength)

		return `${hash_of(bytes)} ${hash_of(new TextEncoder().encode(String(sound.peak)))}`
	})
}

function slot_hashes(slot: string): Record<string, string> {
	return Object.fromEntries(SOUND_ORDER.map((name) => [name, sound_hash(slot, name)]))
}

// Each sound as `<samples hash> <peak hash>`, read before the instruments were split per cue
// (2026-12-13). SOUND 2's game over whine is the dry chip; SOUND 1's and SOUND 3's add the reverb.
const SHARED: Readonly<Record<string, string>> = {
	HISS: 'd59c93d03718e8d7 b4de7e78a1c13479',
	BANG: '56f96fc0720f4dea dc08a4e8bbdd4019',
	RADAR_CLEAR: '1b1f440730335254 4469f737b2dd8040',
	SELECT: 'b307ae41cfecfc36 9e08a62f297ef682',
	WHINE: '98e027c5325d5ee0 52496ded2bfa6ef9',
	CALL: '4a5674c80490f8b9 9e08a62f297ef682',
	ALERT: '856a34fb02d21f3b dc08a4e8bbdd4019',
	CONFIRM_ON: 'dae3388f9a66fbb4 3dee6bb45585ec5c',
	CONFIRM: '395748cb0f7f752f 3dee6bb45585ec5c',
	TICK: '1b7d38261e58ecbe 358e553bf44a364c',
	COUNTDOWN: '35050f93dbe3945a 375878499e83ada1',
	TRILL: 'f1f7156ef9fc9eee 375878499e83ada1',
	QB5: 'c9f1d908b277d2df 375878499e83ada1',
	CLOSE_TOP: '7c7d5d59ab7d8597 e0b251b07c5800bb',
}
const OVER_WHINE_WET = 'e6bd14e0cfc56313 358e553bf44a364c'
const OVER_WHINE_DRY = 'f814cf0f0870582d 358e553bf44a364c'
const GOLDEN: Readonly<Record<string, Readonly<Record<string, string>>>> = {
	'1': { ...SHARED, OVER_WHINE: OVER_WHINE_WET },
	'2': { ...SHARED, OVER_WHINE: OVER_WHINE_DRY },
	'3': { ...SHARED, OVER_WHINE: OVER_WHINE_WET },
}

describe('run_board_sound_codec_instruments golden', () => {
	it('renders every sound of every slot as pinned', () => {
		const hashes = Object.fromEntries(VARIANT_STOPS.map((slot) => [slot, slot_hashes(slot)]))

		expect(hashes).toStrictEqual(GOLDEN)
	})
})
