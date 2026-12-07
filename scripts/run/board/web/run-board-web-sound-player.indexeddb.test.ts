import type { Playing } from '#scripts/run/board/sound/run-board-sound-player'
import { run_board_sound_wav } from '#scripts/run/board/sound/run-board-sound-wav'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Play } from './run-board-web-audio'
import type { run_board_sound_player as Player } from './run-board-web-sound-player'
import type { run_board_sound_store as Store } from './run-board-web-sound-store'

// The browser's player over sounds kept from an earlier page (fake-indexeddb): a play that comes
// before its WAV is read waits for it and plays the very samples rendered; an entry whose bytes the
// browser evicted plays nothing on this page.

const { plays } = vi.hoisted(() => ({ plays: [] as Array<Play> }))

vi.mock('./run-board-web-audio', () => ({
	run_board_web_audio: {
		play: (given: Play) => {
			plays.push(given)

			return vi.fn()
		},
		stop_all: vi.fn(),
	},
}))

const DATABASE = 'josh-run-board-sounds'
const FILE = 'row-0123456789ab.wav'
const RATE = 8000
const SAMPLES = new Int16Array([5, -5, 7])

beforeEach(() => {
	plays.length = 0
	vi.stubGlobal('indexedDB', new IDBFactory())
})

afterEach(() => {
	vi.unstubAllGlobals()
})

async function settled<T>(request: IDBRequest<T>): Promise<T> {
	return await new Promise((resolve) => {
		request.addEventListener('success', () => {
			resolve(request.result)
		})
	})
}

interface Board {
	store: typeof Store
	player: typeof Player
}

// A page: the store and the player loaded afresh, the store's database opened.
async function page(): Promise<Board> {
	vi.resetModules()
	const { run_board_sound_store: store } = await import('./run-board-web-sound-store')
	const { run_board_sound_player: player } = await import('./run-board-web-sound-player')

	await store.open()

	return { store, player }
}

async function drained(): Promise<void> {
	await new Promise((resolve) => {
		setTimeout(resolve, 20)
	})
}

// The sound stored by an earlier page.
async function stored(): Promise<void> {
	const { store } = await page()

	store.write(store.handle_of('', FILE), run_board_sound_wav.wav_of(SAMPLES, RATE))
	await drained()
}

// The stored sound's bytes evicted, its last use left behind.
async function evicted(): Promise<void> {
	const database = await settled(indexedDB.open(DATABASE))

	await settled(database.transaction('sounds', 'readwrite').objectStore('sounds').delete(FILE))
	database.close()
}

// The sound `key` names started as a board starts it: resolved first — the cache reuses a kept
// sound, which starts reading its bytes (`used`) — then played.
function started(board: Board, key: string): Array<Playing> {
	const playing: Array<Playing> = []

	board.store.used(key)
	board.player.start(key, {
		started: (child) => {
			playing.push(child)
		},
		failed: vi.fn(),
	})

	return playing
}

describe('run_board_web_sound_player over a kept sound', () => {
	it('waits for the WAV a play comes before, then plays the samples rendered', async () => {
		await stored()
		const board = await page()
		const key = board.store.handle_of('', FILE)

		started(board, key)
		expect(plays).toStrictEqual([])
		await board.store.when_loaded(key)

		expect(plays[0]?.sound.sample_rate).toBe(RATE)
		expect([...(plays[0]?.sound.samples ?? [])]).toStrictEqual([...SAMPLES])
	})

	// Current behavior, kept as it is: the index named the sound, so this page resolved it unrendered
	// and plays nothing for it; a later page renders it again, as its index no longer names it.
	it('plays nothing for an entry whose bytes were evicted, and tells its exit', async () => {
		await stored()
		await evicted()
		const board = await page()
		const key = board.store.handle_of('', FILE)
		const exited = vi.fn()

		started(board, key)[0]?.on('exit', exited)
		await board.store.when_loaded(key)

		expect([plays, exited.mock.calls.length]).toStrictEqual([[], 1])
		expect(board.store.has(key)).toBe(false)
	})
})
