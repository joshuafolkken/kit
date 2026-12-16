import { describe, expect, it } from 'vitest'
import { core_admission, type LedgerEntry } from './core-admission'

// joshuafolkken/kit#9854: a claim larger than the whole memory budget waited forever, and every claim
// queued behind it with it — a priority `lane:launch` included. Claims behind pass it while it is
// over the budget on its own; it keeps its own hold until memory comes back (joshuafolkken/kit#4451).

const BUDGET_MB = 4000
const OVER_BUDGET_MB = 6000
const LAUNCH_MB = 470
const FITTING_MB = 3000
const CORES = 8
const LATER_MS = 600_000
const BUDGET = { cores: CORES, memory_mb: BUDGET_MB }

function claim(key: string, memory_mb: number, claimed_at: number): LedgerEntry {
	return { key, reservation: { weight: 1, claimed_at, memory_mb } }
}

function running(entry: LedgerEntry): LedgerEntry {
	return { ...entry, reservation: { ...entry.reservation, admitted_at: 0 } }
}

const launch: LedgerEntry = {
	key: 'launch',
	reservation: { weight: 1, claimed_at: LATER_MS, memory_mb: LAUNCH_MB, is_strict_admission: true },
}

describe('core_admission.is_memory_stalled — a claim over the budget on its own', () => {
	it.each([
		[{ weight: 1, claimed_at: 0, memory_mb: OVER_BUDGET_MB }, BUDGET, true],
		[{ weight: 1, claimed_at: 0, memory_mb: FITTING_MB }, BUDGET, false],
		[{ weight: 1, claimed_at: 0, memory_mb: OVER_BUDGET_MB, is_unit: true }, BUDGET, false],
		[
			{ weight: 1, claimed_at: 0, memory_mb: OVER_BUDGET_MB, is_unit: true },
			{ ...BUDGET, memory_pressured: true },
			true,
		],
	])('reads %j against %j as %s', (reservation, budget, expected) => {
		expect(core_admission.is_memory_stalled(reservation, budget)).toBe(expected)
	})
})

describe('core_admission.is_admitted — the queue behind an over-budget claim', () => {
	const large = claim('large', OVER_BUDGET_MB, 0)

	it('keeps holding the over-budget claim itself', () => {
		expect(core_admission.is_admitted('large', [large], BUDGET)).toBe(false)
	})

	it('admits a strict lane:launch queued behind it', () => {
		expect(core_admission.is_admitted('launch', [large, launch], BUDGET)).toBe(true)
	})

	it('still queues a strict claim behind a claim that fits the budget alone', () => {
		const fitting = claim('fitting', FITTING_MB, 0)
		const other = running(claim('other', LAUNCH_MB * 2, 0))

		expect(core_admission.is_admitted('launch', [other, fitting, launch], BUDGET)).toBe(false)
	})
})
