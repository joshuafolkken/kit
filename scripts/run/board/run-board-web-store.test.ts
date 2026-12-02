import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SectionKey } from './run-board-fit'
import { run_board_fold } from './run-board-fold'
import { run_board_web_store } from './run-board-web-store'
import type { Hello, Launch } from './run-board-wire-message'

// joshuafolkken/kit#9182: a browser board keeps its folds, theme and sound switch in the page's own
// record; another version's record, or a refused storage, reads as the launch's own.

const { launch_theme, sound_of, store_of } = run_board_web_store
const AT = { key: 'josh-kit-board', version: 2 }
const LAUNCH: Launch = { theme: 'wopr', icons: undefined, sound: true, folded: ['done'] }
const HELLO: Hello = { type: 'hello', version: 2, seq: 0, launch: LAUNCH }

function refuse(): never {
	throw new Error('SecurityError')
}

// A `localStorage` over a map, or one that refuses every read and write.
function storage_of(
	items: Map<string, string>,
	is_refused = false,
): Pick<Storage, 'getItem' | 'setItem'> {
	return {
		// eslint-disable-next-line unicorn/no-null -- the storage's own answer for no item
		getItem: (key) => (is_refused ? refuse() : (items.get(key) ?? null)),
		setItem: (key, value) => {
			if (is_refused) refuse()
			items.set(key, value)
		},
	}
}

function kept(record: Readonly<Record<string, unknown>>): Map<string, string> {
	return new Map([[AT.key, JSON.stringify(record)]])
}

function stored(items: Map<string, string>): unknown {
	return JSON.parse(items.get(AT.key) ?? 'null')
}

beforeEach(() => {
	vi.stubGlobal('localStorage', storage_of(new Map()))
})

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('run_board_web_store — nothing kept', () => {
	it('starts in the launch’s folds, theme and sound', () => {
		const store = store_of(AT, HELLO, vi.fn())

		expect([...store.load()]).toStrictEqual(['done'])
		expect([launch_theme(AT, HELLO), sound_of(AT, HELLO)]).toStrictEqual(['wopr', true])
	})

	it('reads another version’s record as nothing kept', () => {
		vi.stubGlobal('localStorage', storage_of(kept({ version: 1, theme: 'flux', sound: false })))

		expect([launch_theme(AT, HELLO), sound_of(AT, HELLO)]).toStrictEqual(['wopr', true])
	})

	it('draws keeping nothing where the browser refuses the storage', () => {
		vi.stubGlobal('localStorage', storage_of(new Map(), true))
		const store = store_of(AT, HELLO, vi.fn())

		expect(() => {
			store.save(new Set<SectionKey>(['lanes']))
		}).not.toThrow()
		expect([...store.load()]).toStrictEqual(['done'])
	})
})

describe('run_board_web_store — what the page keeps', () => {
	it('keeps the folds beside the page’s own fields, the board’s sections only', () => {
		const items = kept({ version: AT.version, zoom: 120, folded: ['lanes', 'nope'] })

		vi.stubGlobal('localStorage', storage_of(items))
		const store = store_of(AT, HELLO, vi.fn())

		expect([...store.load()]).toStrictEqual(['lanes'])
		store.save(new Set<SectionKey>(['queued']))
		expect(stored(items)).toStrictEqual({ version: AT.version, zoom: 120, folded: ['queued'] })
	})

	it('round-trips every section the board folds', () => {
		const store = store_of(AT, HELLO, vi.fn())

		store.save(new Set(run_board_fold.SECTIONS))

		expect([...store.load()]).toStrictEqual(run_board_fold.SECTIONS)
	})

	it('starts in the theme kept, none among them, never one the board has not', () => {
		const items = kept({ version: AT.version, theme: '' })

		vi.stubGlobal('localStorage', storage_of(items))
		expect(launch_theme(AT, HELLO)).toBeUndefined()
		store_of(AT, HELLO, vi.fn()).save_theme?.('nope' as never)
		expect(launch_theme(AT, HELLO)).toBe('wopr')
	})

	// joshuafolkken/kit#9216: read before the hello, for the loading box's look.
	it('reads the theme kept before any hello, none where none is kept', () => {
		expect(run_board_web_store.kept_theme(AT)).toBeUndefined()
		vi.stubGlobal('localStorage', storage_of(kept({ version: AT.version, theme: 'flux' })))
		expect(run_board_web_store.kept_theme(AT)).toBe('flux')
	})

	it('keeps the sound switch and tells the page’s button', () => {
		const said = vi.fn()
		const store = store_of(AT, HELLO, said)

		store.save_sound?.(false)

		expect(store.load_sound?.()).toBe(false)
		expect(said).toHaveBeenCalledWith(false)
	})
})

describe('run_board_web_store — the decision section', () => {
	it('keeps the decision section folded and loads it back', () => {
		const items = new Map<string, string>()

		vi.stubGlobal('localStorage', storage_of(items))
		store_of(AT, HELLO, vi.fn()).save(new Set<SectionKey>(['decision']))

		expect(stored(items)).toStrictEqual({ version: AT.version, folded: ['decision'] })
		expect([...store_of(AT, HELLO, vi.fn()).load()]).toStrictEqual(['decision'])
	})

	it('loads a record kept before the decision section, that section open', () => {
		vi.stubGlobal(
			'localStorage',
			storage_of(kept({ version: AT.version, folded: ['lanes', 'done'] })),
		)
		const folded = store_of(AT, HELLO, vi.fn()).load()

		expect([...folded]).toStrictEqual(['lanes', 'done'])
		expect(folded.has('decision')).toBe(false)
	})
})
