import type { CacheDrop } from './eslint-cache-dependencies'

// The cache fact a lint's timing line ends with, and its reader: the gate marks a lint that started
// from an empty cache, so `josh metrics` never counts it (joshuafolkken/kit#9243).

const ABSENT = 'cache absent'
const PRESENT = 'cache present'
const TIMING_MARK = ' timing — '
const SEPARATOR = ' · '
const DROP_PATTERN = /^(\d+) of (\d+) cache entries dropped$/u
const HALF = 2

function drop_fact({ dropped, total }: CacheDrop): string {
	return `${String(dropped)} of ${String(total)} cache entries dropped`
}

// The drop is named only where the cache was there to drop from.
function describe(is_cached: boolean, drop: CacheDrop | undefined): string {
	if (!is_cached) return ABSENT

	return drop === undefined ? PRESENT : `${PRESENT}${SEPARATOR}${drop_fact(drop)}`
}

function is_mostly_dropped(fact: string): boolean {
	const [, dropped, total] = DROP_PATTERN.exec(fact) ?? []

	return Number(total) > 0 && Number(dropped) * HALF >= Number(total)
}

// Cold: no cache, or one that lost at least half its entries before eslint read it. An output with no
// timing line — a skipped lint — is not known cold.
function is_cold(output: string): boolean {
	const line = output.split('\n').find((text) => text.includes(TIMING_MARK))
	const fact = line?.trimEnd().split(SEPARATOR).at(-1) ?? ''

	return fact === ABSENT || is_mostly_dropped(fact)
}

const lint_cache_fact = { describe, is_cold }

export { lint_cache_fact }
