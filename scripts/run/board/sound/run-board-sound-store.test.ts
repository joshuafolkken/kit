import { readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { run_board_sound_store } from './run-board-sound-store'

// The terminal's store for the sound cache: WAV files in a directory.

const { bytes_of, handle_of, has, head_of, used, write } = run_board_sound_store
const create_directory = temporary_directory()
const OLD = new Date('2020-01-01')
const PREFIX = 'run-board-sound-store-'
const FILE = 'a-0123456789ab.wav'

describe('run_board_sound_store', () => {
	it('hands out a file in the scope as a sound’s handle, and has it once written', () => {
		const directory = create_directory(PREFIX)
		const handle = handle_of(directory, FILE)

		expect(handle).toBe(path.join(directory, FILE))
		expect(has(handle)).toBe(false)
		write(handle, new Uint8Array([1, 2, 3]))
		expect(has(handle)).toBe(true)
		expect([...readFileSync(handle)]).toStrictEqual([1, 2, 3])
	})

	it('reads a file’s first bytes', () => {
		const handle = path.join(create_directory(PREFIX), 'b.wav')

		writeFileSync(handle, Buffer.from([9, 8, 7, 6]))

		expect([...head_of(handle, 2)]).toStrictEqual([9, 8])
	})

	it('moves a used file’s modification time to now, and passes over a missing one', () => {
		const handle = path.join(create_directory(PREFIX), 'c.wav')

		writeFileSync(handle, '')
		utimesSync(handle, OLD, OLD)
		used(handle)
		used(`${handle}.missing`)

		expect(statSync(handle).mtimeMs).toBeGreaterThan(OLD.getTime())
	})

	it('reads a whole entry, and gives none for one that is not there', () => {
		const handle = path.join(create_directory(PREFIX), 'd-0123456789ab.f64')

		writeFileSync(handle, Buffer.from([1, 2, 3, 4, 5]))

		expect([...(bytes_of(handle) ?? [])]).toStrictEqual([1, 2, 3, 4, 5])
		expect(bytes_of(`${handle}.missing`)).toBeUndefined()
	})
})
