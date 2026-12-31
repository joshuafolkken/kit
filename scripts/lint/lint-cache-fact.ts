import { gate_labels } from '#scripts/gate/gate-labels'
import type { CacheDrop } from './eslint-cache-dependencies'
import { lint_timing } from './lint-timing'

// The cache fact a lint's timing line ends with, and its reader: the gate marks a lint that started
// from an empty cache, so `josh metrics` never counts it (joshuafolkken/kit#9243).

const ABSENT = 'cache absent'
const PRESENT = 'cache present'
const SEPARATOR = ' · '
// Not anchored to the end: the gate's line names the untyped pass's time after the cache fact.
const DROP_PATTERN = / (\d+) of (\d+) cache entries dropped/u
const HALF = 2

function drop_fact({ dropped, total }: CacheDrop): string {
	return `${String(dropped)} of ${String(total)} cache entries dropped`
}

// The drop is named only where the cache was there to drop from.
function describe(is_cached: boolean, drop: CacheDrop | undefined): string {
	if (!is_cached) return ABSENT

	return drop === undefined ? PRESENT : `${PRESENT}${SEPARATOR}${drop_fact(drop)}`
}

function is_mostly_dropped(detail: string): boolean {
	const [, dropped, total] = DROP_PATTERN.exec(detail) ?? []

	return Number(dropped) * HALF >= Number(total)
}

// Cold: no cache, one that lost at least half its entries to the guard or to eslint's config hash, or
// one with none to lose — the guard discards a cache it cannot read. An output with no timing line is not known cold;
// a skipped eslint prints one that reads as absent.
function is_cold(output: string): boolean {
	const detail = lint_timing.detail_of(gate_labels.LINT_LABEL, output) ?? ''

	return detail.includes(ABSENT) || is_mostly_dropped(detail)
}

const lint_cache_fact = { describe, is_cold }

export { lint_cache_fact }
