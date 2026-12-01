import { IDBDatabase, IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { run_board_sound_store as Store } from './run-board-web-sound-store'

// The browser's sound store when IndexedDB fails: each failure falls back to memory alone, silently,
// and the first one closes the database for the page, so nothing retries in a loop.

type WebStore = typeof Store

const DATABASE = 'josh-run-board-sounds'
const WAV = new Uint8Array([82, 73, 70, 70])
const FILE = 'cue-0123456789ab.wav'
const NEXT = 'cue-ba9876543210.wav'
const NEWER_VERSION = 2
const QUOTA = 'quota exceeded'

const factory = { current: new IDBFactory() }

beforeEach(() => {
	factory.current = new IDBFactory()
	vi.stubGlobal('indexedDB', factory.current)
})

afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

async function page(): Promise<WebStore> {
	vi.resetModules()
	const { run_board_sound_store: store } = await import('./run-board-web-sound-store')

	await store.open()

	return store
}

async function drained(): Promise<void> {
	await new Promise((resolve) => {
		setTimeout(resolve, 20)
	})
}

// Whether a later page finds `file`, written by the page before it.
async function kept(file: string): Promise<boolean> {
	const later = await page()

	return later.has(later.handle_of('', file))
}

describe('run_board_web_sound_store failures', () => {
	it('opens to an empty index where opening throws, and keeps sounds in memory', async () => {
		vi.stubGlobal('indexedDB', {
			open: () => {
				throw new Error('blocked storage')
			},
		})
		const store = await page()
		const key = store.handle_of('', FILE)

		store.write(key, WAV)

		expect(store.bytes_of(key)).toBe(WAV)
	})

	it('gives the database up on a version change from another page', async () => {
		const store = await page()
		const newer = factory.current.open(DATABASE, NEWER_VERSION)

		await new Promise((resolve) => {
			newer.addEventListener('success', resolve)
		})
		newer.result.close()
		store.write(store.handle_of('', FILE), WAV)
		await drained()

		expect(await kept(FILE)).toBe(false)
	})

	it('gives the database up at the first failed transaction and tries none after', async () => {
		const store = await page()
		const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
			throw new Error(QUOTA)
		})

		store.write(store.handle_of('', FILE), WAV)
		store.write(store.handle_of('', NEXT), WAV)

		expect(transaction).toHaveBeenCalledOnce()
		expect(store.bytes_of(store.handle_of('', NEXT))).toBe(WAV)
	})
})

describe('run_board_web_sound_store once the database is given up', () => {
	it('has no stored sound it did not read before', async () => {
		const earlier = await page()

		earlier.write(earlier.handle_of('', FILE), WAV)
		await drained()
		const store = await page()
		const key = store.handle_of('', FILE)

		expect(store.has(key)).toBe(true)
		vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
			throw new Error(QUOTA)
		})
		store.write(store.handle_of('', NEXT), WAV)

		expect(store.has(key)).toBe(false)
		expect(store.has(store.handle_of('', NEXT))).toBe(true)
	})
})

// A request still pending, as it is when its `blocked` is told: its result cannot be read yet.
describe('run_board_web_sound_store.open while blocked', () => {
	it('reads no result of the pending request', async () => {
		const heard = new Map<string, () => void>()

		vi.stubGlobal('indexedDB', {
			open: () => ({
				addEventListener: (name: string, listener: () => void) => heard.set(name, listener),
				get result(): never {
					throw new Error('InvalidStateError')
				},
			}),
		})
		vi.resetModules()
		const { run_board_sound_store: store } = await import('./run-board-web-sound-store')

		void store.open()

		expect(() => {
			heard.get('blocked')?.()
		}).not.toThrow()
	})
})
