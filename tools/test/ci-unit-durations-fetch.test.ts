import { describe, expect, it } from 'vitest'
import { ci_unit_durations_fetch } from './ci-unit-durations-fetch'

// `josh test:durations`: which of a CI run's jobs carry the unit shards' times.

const SUCCESS = 'success'
const FIRST_SHARD = 'Unit Tests (1/2)'
const SECOND_SHARD = 'Unit Tests (2/2)'

describe('ci_unit_durations_fetch.unit_jobs_of — the unit shards of one run', () => {
	it('keeps the unit shards when every one of them passed', () => {
		const jobs = [
			{ id: 1, name: FIRST_SHARD, conclusion: SUCCESS },
			{ id: 2, name: 'Static Checks', conclusion: SUCCESS },
			{ id: 3, name: SECOND_SHARD, conclusion: SUCCESS },
		]

		expect(ci_unit_durations_fetch.unit_jobs_of(jobs).map((job) => job.id)).toStrictEqual([1, 3])
	})

	it('passes over a run whose unit shards were skipped', () => {
		const jobs = [
			{ id: 1, name: FIRST_SHARD, conclusion: 'skipped' },
			{ id: 2, name: SECOND_SHARD, conclusion: SUCCESS },
		]

		expect(ci_unit_durations_fetch.unit_jobs_of(jobs)).toStrictEqual([])
	})
})
