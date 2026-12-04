import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

	it('fails where the store cannot be written', () => {
		vi.spyOn(run_board_sound_store, 'write').mockImplementation(() => {
			throw new Error('read-only store')
		})

		expect(() => run_board_sound_prepare.prepared(THEME, {})).toThrow(/could not be written/u)
	})

	it('orders the shown theme, then the saved one, before the rest, each once', () => {
		const order = run_board_sound_prepare.order_of(['rk800', 'nope', 'wopr', 'rk800'])

		expect(order.slice(0, 2)).toStrictEqual(['rk800', 'wopr'])
		expect(new Set(order).size).toBe(order.length)
	})
})
