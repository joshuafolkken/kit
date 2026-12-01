import { describe, expect, it, vi } from 'vitest'
import { run_board_sound_store } from './run-board-web-sound-store'

// The browser's store for the sound cache, where no IndexedDB opens (this process has none, as a
// private window or blocked storage has none): every sound lives in memory alone, silently. The
// IndexedDB paths — the index read at open, a stored sound read back, the prune of stored sounds —
// need a fake IndexedDB, which the suite does not have.

const { bytes_of, handle_of, has, open, prune, used, when_loaded, write } = run_board_sound_store
const WAV = new Uint8Array([82, 73, 70, 70])

describe('run_board_web_sound_store without IndexedDB', () => {
	it('opens to an empty index, quietly', async () => {
		await expect(open()).resolves.toBeUndefined()
		expect(has(handle_of('', 'none-0123456789ab.wav'))).toBe(false)
	})

	it('keeps a written sound in memory under a key of its own, in the browser’s one scope', () => {
		const key = handle_of(run_board_sound_store.scope(), 'kept-0123456789ab.wav')

		write(key, WAV)

		expect(key).toBe('web-sound:kept-0123456789ab.wav')
		expect(has(key)).toBe(true)
		expect(bytes_of(key)).toBe(WAV)
		expect([...run_board_sound_store.head_of(key, 2)]).toStrictEqual([82, 73])
	})

	it('reads nothing back and fails nothing for a sound it never held', async () => {
		const key = handle_of('', 'missing-0123456789ab.wav')

		used(key)
		await when_loaded(key)

		expect(bytes_of(key)).toBeUndefined()
	})

	it('prunes nothing it does not hold, and throws nothing', () => {
		expect(() => {
			prune()
		}).not.toThrow()
	})

	it('names sounds by the digest the bundle was built with, or a stand-in where none was', () => {
		vi.stubEnv('JOSH_SOUND_SOURCES', 'ignored at run time')

		expect(run_board_sound_store.sources_digest()).toBe('none')
		vi.unstubAllEnvs()
	})
})
