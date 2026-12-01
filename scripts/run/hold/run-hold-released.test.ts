import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { git_directory } from '#scripts/discovery/git-directory'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_single_hold } from '#scripts/lane/lane-single-hold'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_hold } from './run-hold'
import { run_hold_released } from './run-hold-released'

// joshuafolkken/kit#9263: a released hold reads as one never taken, so its release is recorded.

const ISSUE = '9263'
const NOW = new Date('2026-12-01T09:00:00.000Z')
const LANE = '/lanes/9263'
const PREFIX = 'run-hold-released-'
const create_directory = temporary_directory()

function hold_target(): string {
	return path.join(create_directory(PREFIX), 'hold.json')
}

afterEach(() => vi.restoreAllMocks())

describe('lane_single_hold.released_ms', () => {
	it('reads the release of the hold in the lane’s own git directory', () => {
		const own = create_directory(PREFIX)
		const target = run_hold.hold_path(own)

		vi.spyOn(git_directory, 'own_git_directory').mockReturnValue(own)
		run_hold.create_hold(target, ISSUE)
		run_hold_released.record(target, NOW)

		expect(lane_single_hold.released_ms(LANE)).toBe(NOW.getTime())
	})

	it('reads none where the git directory does not resolve', () => {
		vi.spyOn(git_directory, 'own_git_directory').mockReturnValue(undefined)

		expect(lane_single_hold.released_ms(LANE)).toBeUndefined()
	})
})

describe('run_hold_released', () => {
	it('keeps when a claim was released with no event in between', () => {
		const target = hold_target()
		const before_ms = Date.now()

		expect(run_hold.create_hold(target, ISSUE)).toBe(true)
		expect(run_hold_released.released_ms(target)).toBeUndefined()

		run_hold.release_hold(target)

		expect(run_hold.read_hold(target).kind).toBe('free')
		expect(run_hold_released.released_ms(target)).toBeGreaterThanOrEqual(before_ms)
	})

	it('records nothing where there was no hold to release', () => {
		const target = hold_target()

		run_hold.release_hold(target)

		expect(run_hold_released.released_ms(target)).toBeUndefined()
	})

	it('replaces an earlier release', () => {
		const target = hold_target()

		run_hold.create_hold(target, ISSUE)
		run_hold_released.record(target, new Date(0))
		run_hold_released.record(target, NOW)

		expect(run_hold_released.released_ms(target)).toBe(NOW.getTime())
	})
})

describe('run_hold_released — a record that fails', () => {
	it('reads none from a record that does not parse', () => {
		const target = hold_target()

		writeFileSync(`${target}.released`, 'not json')

		expect(run_hold_released.released_ms(target)).toBeUndefined()
	})

	it('still releases the hold where the record cannot be written', () => {
		const target = hold_target()

		run_hold.create_hold(target, ISSUE)
		vi.spyOn(stamp_file, 'replace_stamp').mockImplementation(() => {
			throw new Error('disk full')
		})

		run_hold.release_hold(target)

		expect(run_hold.read_hold(target).kind).toBe('free')
	})
})
