import { describe, expect, it } from 'vitest'
import type { Note } from './run-board-sound-codec-console'
import { run_board_sound_codec_cue_po } from './run-board-sound-codec-cue-po'
import type { Knot } from './run-board-sound-trace'

// The PO cue's chip note: one looped tone near 779.4 Hz, keyed on hard, held flat and cut hard. The
// rendered sound is pinned by `run-board-sound-codec-instruments.golden.test.ts`.

const { PO_CHIP } = run_board_sound_codec_cue_po
const TONE_HZ = 779.4

// A note's envelope as its knots; none for an ADSR.
function knots_of(envelope: Note['envelope']): ReadonlyArray<Knot> {
	return 'attack' in envelope ? [] : envelope
}

describe('run_board_sound_codec_cue_po', () => {
	it('keys one looped tone near the clip’s 779.4 Hz, held 775 ms', () => {
		const [chip] = PO_CHIP

		expect(PO_CHIP).toHaveLength(1)
		expect(chip?.blocks).toBeGreaterThan(0)
		expect(chip?.note.length).toBe(775)
		expect(chip?.note.instrument.pitch).toBeCloseTo(TONE_HZ, 0)
	})

	it('starts and ends at silence, held at full between', () => {
		const envelope = knots_of(PO_CHIP[0]?.note.envelope ?? [])

		expect(envelope.length).toBeGreaterThan(2)
		expect(envelope.at(0)?.[1]).toBe(0)
		expect(envelope.at(-1)?.[1]).toBe(0)
		expect(envelope.slice(1, -1).every(([, level]) => level === 1)).toBe(true)
	})
})
