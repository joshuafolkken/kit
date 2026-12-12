import { describe, expect, it } from 'vitest'
import { run_board_demo_keys } from './run-board-demo-keys'
import { run_board_theme_host_sample } from './theme/host/run-board-theme-host-sample'

// Demo mode's keys: one key each, none taken twice nor by a work's digit, each event one of the demo's.

const {
	CEILING_KEY,
	DEMO_KEY,
	EVENT_OF_KEY,
	PART_OF_KEY,
	SMOOTH_KEY,
	THEME_KEYS,
	keyed,
	theme_index,
} = run_board_demo_keys
const KEYS = [DEMO_KEY, ...EVENT_OF_KEY.keys(), ...PART_OF_KEY.keys()]
const SWITCH_KEYS = [SMOOTH_KEY, CEILING_KEY]
const OVERFLOW = 4
const EVENTS = run_board_theme_host_sample.demo_events('')

describe('run_board_demo_keys', () => {
	it('gives each press its own single key, no digit among them', () => {
		expect(new Set(KEYS).size).toBe(KEYS.length)
		expect(KEYS.filter((key) => !/^\D$/u.test(key))).toStrictEqual([])
	})

	it('plays the demo’s IDLE, PROGRESS, ROW and NOTICE, then the opening and the ending', () => {
		const names = Array.from(EVENT_OF_KEY.values(), (event) => EVENTS[event].name)

		expect(names).toStrictEqual(['IDLE', 'PROGRESS', 'ROW', 'NOTICE'])
		expect([...PART_OF_KEY.values()]).toStrictEqual(['opening', 'ending'])
	})
})

describe('run_board_demo_keys.theme_index', () => {
	it.each([
		['0', 0],
		['9', 9],
		['t', 10],
		['T', 10],
		['y', 11],
		['m', 23],
		[',', 24],
		['.', 25],
	] as const)('picks the work at the place of %s', (key, index) => {
		expect(theme_index(key)).toBe(index)
	})

	it.each(['s', '/', 'f', 'c', 'yy', ''])('picks no work for %j', (key) => {
		expect(theme_index(key)).toBeUndefined()
	})

	it('keeps `0` for no theme, then one key per work in the order of the key string', () => {
		expect(THEME_KEYS).toBe('0123456789tyuiopghjklbnm,.')
		expect(new Set(THEME_KEYS).size).toBe(THEME_KEYS.length)
	})

	it('shares no key with what a key plays or switches', () => {
		expect(
			[...KEYS, ...SWITCH_KEYS].filter((key) => THEME_KEYS.includes(key.toLowerCase())),
		).toStrictEqual([])
	})
})

describe('run_board_demo_keys.keyed', () => {
	it('keeps the works up to the last key and leaves out those past it', () => {
		const values = Array.from({ length: THEME_KEYS.length + OVERFLOW }, (_, index) => `v${index}`)

		expect(keyed(values)).toStrictEqual(values.slice(0, THEME_KEYS.length))
	})

	it('keeps every work where there are fewer than keys', () => {
		expect(keyed(['', 'wopr'])).toStrictEqual(['', 'wopr'])
	})
})
