import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_name } from './run-board-sound-name'
import type { run_board_sound_store as Store } from './run-board-web-sound-store'

// The browser's sound store over a real IndexedDB (fake-indexeddb): sounds kept across page loads —
// a page is the store's module loaded afresh over the same database — and every failure falling
// back to memory alone, the database closed for the page after its first failure.

type WebStore = typeof Store

const DATABASE = 'josh-run-board-sounds'
const USES = 'uses'
const SOUNDS = 'sounds'
const MS_PER_DAY = 86_400_000
const WAV = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4])
const FILE = 'notice-0123456789ab.wav'
const PRIMED = 'rk800-primed'
// The store keeps an entry's bytes as they are; their meaning is the prime's (`run-board-sound-prime.ts`).
const SAMPLES = new Uint8Array([0, 0, 0, 0, 0, 0, 240, 63])

const factory = { current: new IDBFactory() }

beforeEach(() => {
	factory.current = new IDBFactory()
	vi.stubGlobal('indexedDB', factory.current)
})

afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

// A page: the store's module loaded afresh, its database opened.
async function page(): Promise<WebStore> {
	vi.resetModules()
	const { run_board_sound_store: store } = await import('./run-board-web-sound-store')

	await store.open()

	return store
}

async function settled<T>(request: IDBRequest<T>): Promise<T> {
	return await new Promise((resolve, reject) => {
		request.addEventListener('success', () => {
			resolve(request.result)
		})
		request.addEventListener('error', () => {
			reject(new Error('request failed'))
		})
	})
}

// The database as the store leaves it, opened beside the store's own connection.
async function raw(): Promise<IDBDatabase> {
	return await settled(factory.current.open(DATABASE))
}

async function read(store_name: string, key: string): Promise<unknown> {
	const database = await raw()
	const value = await settled(database.transaction(store_name).objectStore(store_name).get(key))

	database.close()

	return value
}

// `files` stored as an earlier page left them, each last used `age_days` ago, its bytes or none.
async function seeded(
	files: ReadonlyArray<[string, number, Uint8Array | undefined]>,
): Promise<void> {
	const store = await page()

	store.prune()
	const database = await raw()
	const transaction = database.transaction([USES, SOUNDS], 'readwrite')

	for (const [file, age_days, wav] of files) {
		transaction.objectStore(USES).put(Date.now() - age_days * MS_PER_DAY, file)
		if (wav !== undefined) transaction.objectStore(SOUNDS).put(wav, file)
	}

	await new Promise((resolve) => {
		transaction.addEventListener('complete', resolve)
	})
	database.close()
}

// Lets the store's own asynchronous writes and reads finish.
async function drained(): Promise<void> {
	await new Promise((resolve) => {
		setTimeout(resolve, 20)
	})
}

describe('run_board_web_sound_store across pages', () => {
	it('finds a sound an earlier page wrote, and reads it back bit for bit', async () => {
		const first = await page()

		first.write(first.handle_of('', FILE), WAV)
		await drained()
		const second = await page()
		const key = second.handle_of('', FILE)

		expect(second.has(key)).toBe(true)
		expect(second.bytes_of(key)).toBeUndefined()
		second.used(key)
		await second.when_loaded(key)
		expect([...(second.bytes_of(key) ?? [])]).toStrictEqual([...WAV])
	})

	it('stores a rendered sound and its last use after the render', async () => {
		const store = await page()

		store.write(store.handle_of('', FILE), WAV)
		await drained()

		expect([...((await read(SOUNDS, FILE)) as Uint8Array)]).toStrictEqual([...WAV])
		expect(typeof (await read(USES, FILE))).toBe('number')
	})

	it('records a reused sound’s last use, once a page', async () => {
		await seeded([[FILE, 10, WAV]])
		const store = await page()
		const key = store.handle_of('', FILE)

		store.used(key)
		store.used(key)
		await drained()

		expect(Date.now() - ((await read(USES, FILE)) as number)).toBeLessThan(MS_PER_DAY)
	})
})

// Another page deletes a sound after this one read the index.
async function deleted(): Promise<void> {
	const database = await raw()
	const transaction = database.transaction([USES, SOUNDS], 'readwrite')

	transaction.objectStore(USES).delete(FILE)
	transaction.objectStore(SOUNDS).delete(FILE)
	await new Promise((resolve) => {
		transaction.addEventListener('complete', resolve)
	})
	database.close()
}

describe('run_board_web_sound_store over a sound another page deleted', () => {
	it('records no use of it, so this page and a later one render it again', async () => {
		await seeded([[FILE, 10, WAV]])
		const store = await page()
		const key = store.handle_of('', FILE)

		await deleted()
		store.used(key)
		await drained()

		expect(store.has(key)).toBe(false)
		expect(await read(USES, FILE)).toBeUndefined()
		const later = await page()

		expect(later.has(key)).toBe(false)
	})

	it('drops an index entry left without its sound', async () => {
		await seeded([[FILE, 10, undefined]])
		const store = await page()

		store.used(store.handle_of('', FILE))
		await drained()

		expect(await read(USES, FILE)).toBeUndefined()
	})
})

// A theme's primed samples as this bundle's sources name them (`run-board-sound-wav.ts` →
// `stored_bytes`), or as an older bundle's did.
function primed_file(store: WebStore, sources = store.sources_digest()): string {
	return run_board_sound_name.file_name_of(PRIMED, [PRIMED], sources, 'f64')
}

describe('run_board_web_sound_store.open preloading the primed samples', () => {
	it('reads this bundle’s primed samples into memory with no use asked for', async () => {
		const current = primed_file(await page())

		await seeded([
			[current, 1, SAMPLES],
			[FILE, 1, WAV],
		])
		const store = await page()

		await drained()

		expect([...(store.bytes_of(store.handle_of('', current)) ?? [])]).toStrictEqual([...SAMPLES])
		expect(store.bytes_of(store.handle_of('', FILE))).toBeUndefined()
	})

	it('leaves an older bundle’s primed samples unread', async () => {
		const older = primed_file(await page(), 'older-sources')

		await seeded([[older, 1, SAMPLES]])
		const store = await page()

		await drained()

		expect(store.bytes_of(store.handle_of('', older))).toBeUndefined()
	})

	it('answers before the samples are read: open waits for none of them', async () => {
		const current = primed_file(await page())

		await seeded([[current, 1, SAMPLES]])
		const store = await page()

		expect(store.bytes_of(store.handle_of('', current))).toBeUndefined()
		await store.when_loaded(store.handle_of('', current))
		expect(store.bytes_of(store.handle_of('', current))).toBeDefined()
	})
})

describe('run_board_web_sound_store.prune', () => {
	it('deletes the stored sounds unused for 30 days and keeps the rest', async () => {
		const [old_file, new_file] = ['old-0123456789ab.wav', 'new-0123456789ab.wav']

		await seeded([
			[old_file, 45, WAV],
			[new_file, 2, WAV],
		])
		const store = await page()

		store.prune()
		await drained()

		expect(store.has(store.handle_of('', old_file))).toBe(false)
		expect(await read(SOUNDS, old_file)).toBeUndefined()
		expect(await read(USES, new_file)).toBeDefined()
	})
})
