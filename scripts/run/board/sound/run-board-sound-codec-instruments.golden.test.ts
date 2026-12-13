import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'
import { run_board_sound_palettes_codec } from './run-board-sound-palettes-codec'
import type { Palette } from './run-board-sound-score'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// Every codec sound in every sound set (SOUND 1–3), pinned by its 16-bit PCM's and its peak's
// hashes: a change to one cue's instruments leaves every other sound as it was
// (`theme-sound-check.md` → "Slots and approval"). The PCM, not the float samples, is hashed: float
// math differs in the last bits between platforms (macOS and the Linux CI runner), the rounded PCM
// does not.

const { CODEC, CODEC_VARIANTS, SOUND_ORDER } = run_board_sound_palettes_codec
const { VARIANT_STOPS, within } = run_board_sound_codec_variant
const { pcm } = run_board_sound_shape
const HASH_LENGTH = 16
const TIMEOUT_MS = 30_000

function hash_of(bytes: Uint8Array): string {
	return createHash('sha256').update(bytes).digest('hex').slice(0, HASH_LENGTH)
}

function palette_of(slot: string): Palette {
	return slot === VARIANT_STOPS[0] ? CODEC : (CODEC_VARIANTS[slot] ?? CODEC)
}

function sound_hash(slot: string, name: string): string {
	return within(slot, function rendered(): string {
		const sound = palette_of(slot).sounds?.get(name)?.() ?? { peak: 0, layers: [] }
		const samples = pcm(run_board_sound_voice.sound_samples(sound), sound.peak)
		const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength)

		return `${hash_of(bytes)} ${hash_of(new TextEncoder().encode(String(sound.peak)))}`
	})
}

function slot_hashes(slot: string): Record<string, string> {
	return Object.fromEntries(SOUND_ORDER.map((name) => [name, sound_hash(slot, name)]))
}

// Each sound as `<PCM hash> <peak hash>`, matching the render from before the instruments were split
// per cue (2026-12-13), plus the cues added after. Every slot plays the same sounds: the game over
// whine carries the reverb on SOUND 1–3 since the ordered S1=S2=S3 unification.
const SHARED: Readonly<Record<string, string>> = {
	HISS: 'd6eff35145486387 b4de7e78a1c13479',
	BANG: '53fbfc21df8369ae dc08a4e8bbdd4019',
	RADAR_CLEAR: 'a42629856f89a207 4469f737b2dd8040',
	SELECT: '52b6e05b12c7d639 9e08a62f297ef682',
	WHINE: 'cde980b336905373 52496ded2bfa6ef9',
	CALL: 'c84185eb9e57e345 9e08a62f297ef682',
	ALERT: '8007e5bb59a61cef dc08a4e8bbdd4019',
	CONFIRM_ON: '01f1cedb63138266 3dee6bb45585ec5c',
	CONFIRM: '620a90fefae394c0 3dee6bb45585ec5c',
	TICK: 'a5bc1f017ede594a 358e553bf44a364c',
	COUNTDOWN: 'f20e6bde8f997586 375878499e83ada1',
	TRILL: '1d3d4840c779c721 375878499e83ada1',
	QB5: '63994eb094e67a3b 375878499e83ada1',
	CLOSE_TOP: 'c98042f781e56d5a e0b251b07c5800bb',
	OVER_WHINE: '75220b58f8f29d41 358e553bf44a364c',
	BLACKOUT: 'a84f49abd10a1ba8 375878499e83ada1',
	ALERT_WHINE: 'e67dad1a2858ef16 25bd2b45a85ee4f5',
	JOSH: '598af911a6884a6d 5b77c0a957ea84c0',
	PO: 'fd67133413f3dbe6 375878499e83ada1',
	JOSH_1: 'f9a1c84c076c7aab 5b77c0a957ea84c0',
	JOSH_2: 'ce27e3471bd6342f 5b77c0a957ea84c0',
	QB3: 'fe3581c5fb79de1a ee30834eb5b6163a',
	DROP: 'c9f02257501451bc 4469f737b2dd8040',
}
const GOLDEN: Readonly<Record<string, Readonly<Record<string, string>>>> = {
	'1': SHARED,
	'2': SHARED,
	'3': SHARED,
}

describe('run_board_sound_codec_instruments golden', () => {
	it('pins exactly the variant slots', () => {
		expect(Object.keys(GOLDEN)).toStrictEqual([...VARIANT_STOPS])
	})

	// One test per slot, each with room: all three slots in one test ran 12.5 s on the CI runner, and
	// SOUND 1 alone carries the first render's one-time setup (about 90% of the whole locally).
	it.each([...VARIANT_STOPS])(
		'renders every sound of SOUND %s as pinned',
		(slot) => {
			expect(slot_hashes(slot)).toStrictEqual(GOLDEN[slot])
		},
		TIMEOUT_MS,
	)
})
