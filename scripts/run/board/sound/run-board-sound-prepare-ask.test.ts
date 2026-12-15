import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'

// A preparer's asks are told apart by their ids — a theme, one part at one length, one sound by its
// key — and a message is taken as an ask only where it is well formed.

const { ask_in, is_single, part_ask, sound_ask, theme_ask } = run_board_sound_prepare_ask
const { within } = run_board_sound_codec_variant
const ROW = { kind: 'row', letters: 12, text: 'twelve words', key: '12-a' } as const

// A typing loop is asked for at the pace its place types (`Channel.letter_ms`), one ask a pace.
describe('run_board_sound_prepare_ask.typing_ask', () => {
	const { typing_ask } = run_board_sound_prepare_ask

	it('names the theme’s typing loop by its pace, and is a single sound', () => {
		expect(typing_ask('wopr', 50)).toStrictEqual({
			id: 'wopr:typing:50',
			theme: 'wopr',
			typing: 50,
			variant: '1',
		})
		expect(typing_ask('wopr', 25).id).not.toBe(typing_ask('wopr', 50).id)
		expect(is_single(typing_ask('wopr', 50))).toBe(true)
	})
})

describe('run_board_sound_prepare_ask — ids', () => {
	it('names a theme, a part at a length and a sound by its key apart', () => {
		const ids = [
			theme_ask('rk800').id,
			part_ask('rk800', ['opening', 3000]).id,
			part_ask('rk800', ['opening', 3050]).id,
			sound_ask('rk800', ROW).id,
			sound_ask('wopr', ROW).id,
		]

		expect(new Set(ids).size).toBe(ids.length)
		expect(sound_ask('rk800', { ...ROW, text: 'other words!' }).id).toBe(sound_ask('rk800', ROW).id)
	})
})

describe('run_board_sound_prepare_ask — variants', () => {
	it('names a single sound’s variant in its id past the first, the first’s id as it was', () => {
		expect(within('1', () => part_ask('codec', ['opening', 3000]))).toStrictEqual({
			id: 'codec:opening:3000',
			theme: 'codec',
			part: ['opening', 3000],
			variant: '1',
		})
		expect(
			within('2', () => [
				part_ask('codec', ['opening', 3000]).id,
				sound_ask('codec', ROW).id,
				run_board_sound_prepare_ask.typing_ask('codec', 50).id,
			]),
		).toStrictEqual(['codec:opening:3000:2', 'codec:row:12-a:2', 'codec:typing:50:2'])
		expect(within('2', () => sound_ask('codec', ROW).variant)).toBe('2')
		expect(ask_in({ id: 'codec:ending:900:2', theme: 'codec', variant: '2' })?.variant).toBe('2')
	})

	it('tells a single sound an effect waits on from a theme', () => {
		expect(
			[theme_ask('skynet'), part_ask('skynet', ['ending', 900]), sound_ask('skynet', ROW)].map(
				(ask) => is_single(ask),
			),
		).toStrictEqual([false, true, true])
	})
})

describe('run_board_sound_prepare_ask.ask_in — a message read as an ask', () => {
	it('keeps a well-formed part or sound, drops a malformed one, and takes no message without an id', () => {
		expect(ask_in(sound_ask('rk800', ROW))).toStrictEqual(sound_ask('rk800', ROW))
		expect(
			ask_in({ id: 'x', theme: 'rk800', part: ['middle', 1], sound: { kind: 'notice' } }),
		).toStrictEqual({ id: 'x', theme: 'rk800' })
		expect(ask_in({ theme: 'rk800' })).toBeUndefined()
	})
})
