import type { CommandEntry } from '#scripts/josh/josh-command-types'
import { unit_worker_share } from '#scripts/test/unit-worker-share'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gate_plan } from './gate-plan'

const { MEASURED_CORES } = gate_plan
const { MAIN_PROCESS_CORES, MIN_WORKERS } = unit_worker_share
// The two related scopes joshuafolkken/kit#5135 measured: a typical narrowed run and the whole suite.
const NARROW_FILES = 69
const SUITE_FILES = 2080
const NARROW_WORKERS = 3

function weight_of(files: number): number {
	return gate_plan.scoped_unit_weight(files, MEASURED_CORES, 0, 0)
}

// joshuafolkken/kit#5135: a 69-file `josh test:related` claimed the same width as the whole suite, so
// every other lane's unit claim waited behind a twenty-second run for the full width to free.
describe('gate_plan.scoped_unit_weight — the cores a narrowed related run reserves', () => {
	it('claims less for a 69-file scope than for a 2080-file one', () => {
		expect(weight_of(NARROW_FILES)).toBeLessThan(weight_of(SUITE_FILES))
	})

	it('claims at least the minimum workers and vitest itself', () => {
		expect(weight_of(gate_plan.FILES_PER_WORKER)).toBe(MIN_WORKERS + MAIN_PROCESS_CORES)
	})

	// joshuafolkken/kit#10095: 29 files a worker, so 69 files want three.
	it('opens three workers for a 69-file scope', () => {
		expect(weight_of(NARROW_FILES)).toBe(NARROW_WORKERS + MAIN_PROCESS_CORES)
	})

	it('caps a 69-file scope at the share the live lanes leave', () => {
		const lanes = MEASURED_CORES

		expect(gate_plan.scoped_unit_weight(NARROW_FILES, MEASURED_CORES, 0, lanes)).toBe(
			gate_plan.direct_unit_weight(MEASURED_CORES, 0, lanes),
		)
		expect(gate_plan.direct_unit_weight(MEASURED_CORES, 0, lanes)).toBeLessThan(
			NARROW_WORKERS + MAIN_PROCESS_CORES,
		)
	})

	it('never claims more than a direct unit run does', () => {
		expect(weight_of(SUITE_FILES)).toBe(gate_plan.direct_unit_weight(MEASURED_CORES, 0, 0))
	})

	it('opens one worker for each FILES_PER_WORKER files between the bounds', () => {
		const workers = MIN_WORKERS + 1

		expect(weight_of(gate_plan.FILES_PER_WORKER * workers)).toBe(workers + MAIN_PROCESS_CORES)
	})
})

// joshuafolkken/kit#6682: a claim left to its defaults divides by the lanes the machine has live.
describe('gate_plan unit weights — the live lanes read by default', () => {
	const LANES = 3

	beforeEach(() => {
		vi.spyOn(unit_worker_share, 'live_lane_count').mockReturnValue(LANES)
	})

	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('sizes a direct run by the live lanes', () => {
		expect(gate_plan.direct_unit_weight(MEASURED_CORES, 0)).toBe(
			gate_plan.direct_unit_weight(MEASURED_CORES, 0, LANES),
		)
	})

	it('sizes a scoped run by the live lanes', () => {
		expect(gate_plan.scoped_unit_weight(SUITE_FILES, MEASURED_CORES, 0)).toBe(
			gate_plan.scoped_unit_weight(SUITE_FILES, MEASURED_CORES, 0, LANES),
		)
	})
})

// joshuafolkken/kit#9854: dispatch hands a declared load the command's arguments, which must not land
// in `direct_unit_weight`'s machine parameters.
describe('gate_plan.DIRECT_UNIT_CLAIM — the weight read with the command arguments', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('claims the direct unit weight whatever arguments the command was given', () => {
		vi.spyOn(unit_worker_share, 'live_run_count').mockReturnValue(0)
		vi.spyOn(unit_worker_share, 'live_lane_count').mockReturnValue(1)
		const entry: Pick<CommandEntry, 'core_weight'> = gate_plan.DIRECT_UNIT_CLAIM
		const weight = typeof entry.core_weight === 'function' ? entry.core_weight(['--shard=1/3']) : 0

		expect(weight).toBe(gate_plan.direct_unit_weight())
	})
})
