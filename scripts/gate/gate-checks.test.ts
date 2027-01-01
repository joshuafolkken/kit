import { DEV_COMMANDS } from '#scripts/josh/josh-commands-development'
import { describe, expect, it, vi } from 'vitest'
import { core_weights } from './core-weights'
import { gate_checks, type GateCheck } from './gate-checks'
import { gate_labels } from './gate-labels'
import { project_checks } from './project-checks'

const { EXPORTS_LABEL, LOCKFILE_LABEL, METRICS_LABEL, UNIT_LABEL } = gate_labels

function labels(checks: ReadonlyArray<GateCheck>): ReadonlyArray<string> {
	return checks.map((check) => check.label)
}

describe('gate_checks.select_gate_checks', () => {
	it('adds the unit check last only when the unit suite is included', () => {
		expect(labels(gate_checks.select_gate_checks(true, true, true)).at(-1)).toBe(UNIT_LABEL)
		expect(labels(gate_checks.select_gate_checks(false))).not.toContain(UNIT_LABEL)
	})

	it('drops the kit-only checks outside kit', () => {
		const consumer = labels(gate_checks.select_gate_checks(false, false, true))

		expect(consumer).not.toContain(METRICS_LABEL)
		expect(consumer).not.toContain(LOCKFILE_LABEL)
		expect(consumer).toContain(EXPORTS_LABEL)
	})

	it('includes the whole-tree checks by default only without the unit suite', () => {
		expect(labels(gate_checks.select_gate_checks(false))).toContain(EXPORTS_LABEL)
		expect(labels(gate_checks.select_gate_checks(true))).not.toContain(EXPORTS_LABEL)
	})

	// joshuafolkken/kit#7977: a main checkout's gate takes the capped selection a lane's does.
	it('runs the unit check as a bare test:related, in every checkout', () => {
		const unit = gate_checks.select_gate_checks(true, true, true).at(-1)

		expect(unit).toMatchObject({ target: gate_labels.UNIT_TARGET, args: [] })
	})
})

describe('gate_checks.selected_checks', () => {
	it('reads an empty selection as the lane gate', () => {
		expect(gate_checks.selected_checks({})).toEqual(gate_checks.LANE_GATE_CHECKS)
	})

	it('passes an explicit selection through to select_gate_checks', () => {
		const selection = { is_unit_included: false, is_kit_repository: false }

		expect(gate_checks.selected_checks(selection)).toEqual(
			gate_checks.select_gate_checks(false, false),
		)
	})
})

describe('gate_checks.whole_tree_labels', () => {
	it('names both whole-tree checks in kit and only the shared one in a consumer', () => {
		expect(gate_checks.whole_tree_labels()).toEqual([EXPORTS_LABEL, METRICS_LABEL])
		expect(gate_checks.whole_tree_labels(false)).toEqual([EXPORTS_LABEL])
	})
})

// joshuafolkken/kit#10096: an unnamed `memory_mb` is admitted as 0, so a dropped one is silent.
describe('the exports:unused memory reservation', () => {
	it('is held by the gate check', () => {
		const check = gate_checks.STATIC_CHECKS.find((entry) => entry.label === EXPORTS_LABEL)

		expect(check?.memory_mb).toBe(core_weights.MEMORY_MB.exports_unused)
	})

	it('is held by the direct command', () => {
		const declared = DEV_COMMANDS['exports:unused']?.memory_mb

		expect(typeof declared === 'function' && declared([])).toBe(
			core_weights.MEMORY_MB.exports_unused,
		)
	})

	it('is not held in a consumer, whose run only prints a skip notice', () => {
		vi.spyOn(project_checks, 'is_kit_repository').mockReturnValueOnce(false)
		const declared = DEV_COMMANDS['exports:unused']?.memory_mb
		const check = gate_checks
			.select_gate_checks(false, false)
			.find((entry) => entry.label === EXPORTS_LABEL)

		expect(typeof declared === 'function' && declared([])).toBe(0)
		expect(check?.memory_mb).toBe(0)
	})
})

describe('the lint check reservation', () => {
	it.each([
		['oxlint', true],
		['lint', false],
	] as const)('holds the %s row in the gate and the direct command', (row, is_oxlint) => {
		const has_config = vi.spyOn(project_checks, 'has_config').mockReturnValue(is_oxlint)
		const check = gate_checks.STATIC_CHECKS.find((entry) => entry.label === gate_labels.LINT_LABEL)
		const declared = DEV_COMMANDS['lint']?.core_weight

		expect(check?.reserved_cores).toBe(core_weights.CORE_WEIGHTS[row])
		expect(check?.memory_mb).toBe(core_weights.MEMORY_MB[row])
		expect(typeof declared === 'function' && declared([])).toBe(core_weights.CORE_WEIGHTS[row])
		has_config.mockRestore()
	})
})

describe('gate_checks.has_unit_check', () => {
	it('answers from the checks rather than a flag', () => {
		expect(gate_checks.has_unit_check(gate_checks.GATE_CHECKS)).toBe(true)
		expect(gate_checks.has_unit_check(gate_checks.STATIC_CHECKS)).toBe(false)
	})
})
