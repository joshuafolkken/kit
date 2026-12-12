import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'
import { run_board_sound_prepare } from './run-board-sound-prepare'
import { run_board_sound_store } from './run-board-sound-store'

// A theme prepared ahead of its first showing: on an empty store it renders and writes what the showing
// needs, on a full one it renders nothing, and where the store cannot be written it fails rather than
// say the theme is ready.

const create_directory = temporary_directory()
// The theme whose first showing renders the least.
const THEME = 'skynet'
const PREPARE_MS = 30_000

beforeEach(() => {
	vi.spyOn(run_board_sound_store, 'scope').mockReturnValue(create_directory('josh-prepare-'))
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_sound_prepare.prepared', () => {
	it(
		'renders a theme once into an empty store, then nothing',
		() => {
			expect(run_board_sound_prepare.prepared(THEME).renders).toBeGreaterThan(0)
			expect(run_board_sound_prepare.prepared(THEME).renders).toBe(0)
		},
		PREPARE_MS,
	)

	it(
		'renders the part or the event sound asked alone, and nothing for it once it is stored',
		() => {
			const part = { part: ['opening', 1500] } as const
			const sound = { sound: { kind: 'row', letters: 9, text: 'abcdefghi', key: '9' } } as const

			expect(run_board_sound_prepare.prepared(THEME, part).renders).toBe(1)
			expect(run_board_sound_prepare.prepared(THEME, part).renders).toBe(0)
			expect(run_board_sound_prepare.prepared(THEME, sound).renders).toBe(1)
			expect(run_board_sound_prepare.prepared(THEME, sound).renders).toBe(0)
		},
		PREPARE_MS,
	)
})

// A codec ask renders the sound variant it carries, the one in force back after.
describe('run_board_sound_prepare.prepared — a sound variant', () => {
	it(
		'renders the progress of each variant asked as a track of its own',
		() => {
			const sound = { kind: 'progress', letters: 7, text: 'abcdefg', key: '7' } as const
			const { variant } = run_board_sound_codec_variant
			const before = variant()

			expect(run_board_sound_prepare.prepared('codec', { sound, variant: '1' }).renders).toBe(1)
			expect(run_board_sound_prepare.prepared('codec', { sound, variant: '2' }).renders).toBe(1)
			expect(run_board_sound_prepare.prepared('codec', { sound, variant: '2' }).renders).toBe(0)
			expect(variant()).toBe(before)
		},
		PREPARE_MS,
	)
})

function read_only(): void {
	vi.spyOn(run_board_sound_store, 'write').mockImplementation(() => {
		throw new Error('read-only store')
	})
}

describe('run_board_sound_prepare.prepared — a store that cannot be written', () => {
	it('fails a theme', () => {
		read_only()

		expect(() => run_board_sound_prepare.prepared(THEME, {})).toThrow(/could not be written/u)
	})

	it('fails a part or an event sound whose write fails, every time it is asked, never as silent', () => {
		read_only()
		const sound = { sound: { kind: 'row', letters: 41, text: 'x'.repeat(41), key: '41' } } as const

		for (const ask of [{ part: ['ending', 1701] } as const, sound, sound]) {
			expect(() => run_board_sound_prepare.prepared(THEME, ask)).toThrow(/could not be written/u)
		}
	})
})
