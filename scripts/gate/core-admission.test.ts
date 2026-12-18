import { describe, expect, it } from 'vitest'
import { core_admission, type LedgerEntry } from './core-admission'
import { machine_capacity } from './machine-capacity'

// joshuafolkken/kit#3371: the machine reading holds only what a tool has already allocated, so a claim
// admitted moments ago must not have its declared memory added back onto the free memory — that
// admitted the next claim into memory about to be taken. And a claim admitted past the budget for
// memory must not be reported as a core shortfall.

const NOW = 100_000
const TOOL_MEMORY_MB = 2400
const TOOL_CORES = 2
const LEDGER_CORES = 9
const BUDGET_CORES = 11
const FREE_MB = 5000
const WAITED_MS = 120_000

function admitted(key: string, admitted_at: number | undefined): LedgerEntry {
	return {
		key,
		reservation: { weight: TOOL_CORES, claimed_at: 0, memory_mb: TOOL_MEMORY_MB, admitted_at },
	}
}

describe('core_admission.ledger_load — the load already inside the machine reading', () => {
	it('counts the cores but not the memory of a claim admitted moments ago', () => {
		expect(core_admission.ledger_load([admitted('fresh', NOW)], NOW)).toEqual({
			cores: TOOL_CORES,
			memory_mb: 0,
		})
	})

	it('counts a claim admitted at least the ramp-up window ago', () => {
		const ramped = admitted('ramped', NOW - core_admission.RAMP_UP_MS)

		expect(core_admission.ledger_load([ramped], NOW)).toEqual({
			cores: TOOL_CORES,
			memory_mb: TOOL_MEMORY_MB,
		})
	})

	it('leaves out a claim that has not been admitted', () => {
		expect(core_admission.ledger_load([admitted('waiting', undefined)], NOW)).toEqual({
			cores: 0,
			memory_mb: 0,
		})
	})

	it.each([core_admission.RAMP_UP_MS - 1, core_admission.RAMP_UP_MS])(
		'accounts for a growing tool at age %i independently of its actual allocation',
		(age) => {
			const running = admitted('running', NOW - age)
			const ledger = core_admission.ledger_load([running], NOW)
			const reading = { busy_cores: 0, available_mb: TOOL_MEMORY_MB }
			const budget = machine_capacity.machine_budget(BUDGET_CORES, reading, ledger)
			const is_ramped = age >= core_admission.RAMP_UP_MS

			expect(budget.memory_mb).toBe(TOOL_MEMORY_MB * (is_ramped ? 2 : 1))
			expect(
				core_admission.is_admitted('next', [running, admitted('next', undefined)], budget),
			).toBe(is_ramped)
		},
	)
})

// The heavy waiter fits the whole budget and is held only by the running claim beside it: one larger
// than the whole budget is memory-stalled and passed at any age (joshuafolkken/kit#9854).
describe('memory admission with bounded light-claim bypass', () => {
	it.each([1, core_admission.HEAVIER_BYPASS_WINDOW_MS])('bounds bypass at claim age %i', (age) => {
		const running = admitted('running', 0)
		const heavy = admitted('heavy', undefined)
		const light = { key: 'light', reservation: { weight: 1, claimed_at: age, memory_mb: 1 } }
		const entries = [running, heavy, light]
		const budget = { cores: BUDGET_CORES, memory_mb: TOOL_MEMORY_MB + 1 }

		expect(core_admission.is_admitted('heavy', entries, budget)).toBe(false)
		expect(core_admission.is_admitted('light', entries, budget)).toBe(age === 1)
	})
})

describe('core_admission.describe_overflow — the summary line past the budget', () => {
	it('names the memory held against the memory budget when memory was read', () => {
		const note = core_admission.describe_overflow({
			overflow: {
				waited_ms: WAITED_MS,
				ledger: { cores: LEDGER_CORES, memory_mb: FREE_MB + TOOL_MEMORY_MB },
				budget: { cores: BUDGET_CORES, memory_mb: FREE_MB },
			},
		})

		expect(note).toBe(
			'started past the core budget after 120s — the ledger held 9 cores against a budget of 11 and 7400 MB of memory against 5000 MB',
		)
	})

	it('says nothing about memory when no memory limit was read', () => {
		const note = core_admission.describe_overflow({
			overflow: {
				waited_ms: WAITED_MS,
				ledger: { cores: LEDGER_CORES, memory_mb: TOOL_MEMORY_MB },
				budget: { cores: BUDGET_CORES, memory_mb: Infinity },
			},
		})

		expect(note).not.toContain('MB')
	})
})

// joshuafolkken/kit#4451: even a lone gate must respect a host-wide swap stall when its claim
// needs more memory than is free.
describe('core_admission.is_admitted — the oldest claim under a swap stall', () => {
	const STALL_FREE_MB = 1700
	const BESIDE_FREE_MB = 3400
	const lone = [admitted('lone', undefined)]

	it('holds the oldest claim while swap traffic runs and its memory is not free', () => {
		const budget = { cores: BUDGET_CORES, memory_mb: STALL_FREE_MB, memory_pressured: true }

		expect(core_admission.is_admitted('lone', lone, budget)).toBe(false)
	})

	it('holds the oldest claim heavier than free memory even without swap traffic', () => {
		const budget = { cores: BUDGET_CORES, memory_mb: STALL_FREE_MB, memory_pressured: false }

		expect(core_admission.is_admitted('lone', lone, budget)).toBe(false)
	})

	it('names the oldest claim held by the stall', () => {
		const budget = { cores: BUDGET_CORES, memory_mb: STALL_FREE_MB, memory_pressured: true }

		expect(core_admission.is_memory_held('lone', lone, budget)).toBe(true)
	})

	it('holds a claim beside a running one when their memory together is not free', () => {
		// Room for the claim alone, not for it beside the running claim.
		const budget = { cores: BUDGET_CORES, memory_mb: BESIDE_FREE_MB, memory_pressured: true }
		const beside = [...lone, admitted('running', 0)]

		expect(core_admission.is_memory_held('lone', beside, budget)).toBe(true)
	})

	it('releases a claim beside a running one when their memory together is free', () => {
		const budget = { cores: BUDGET_CORES, memory_mb: FREE_MB, memory_pressured: true }
		const light = { key: 'light', reservation: { weight: TOOL_CORES, claimed_at: 0, memory_mb: 1 } }

		expect(core_admission.is_memory_held('light', [light, admitted('running', 0)], budget)).toBe(
			false,
		)
	})

	it('runs the oldest claim under swap traffic when its memory is free', () => {
		const budget = { cores: BUDGET_CORES, memory_mb: FREE_MB, memory_pressured: true }

		expect(core_admission.is_admitted('lone', lone, budget)).toBe(true)
	})
})
