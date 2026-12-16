import { stripVTControlCharacters } from 'node:util'
import type { Durations } from '#scripts/test/unit-durations'

// The pure half of `josh test:durations`: the per-file test time each CI unit shard's log prints, and
// the record the shards are balanced by (`duration-shard.ts`) built as the per-file median across
// runs. The record is test time as CI measures it, from one writer: a local run measures another
// machine, and vitest's own elapsed time there counts the imports too. `ci-unit-durations-fetch.ts`
// reads the logs.

// A passed file's line: the check mark, an optional vitest project token, the file, its test count in
// parentheses and its time in `ms` or `s`. A skipped file prints no time, so it never matches.
const PASSED_FILE_LINE =
	/✓\s+(?:\S+\s+)?(?<file>\S+\.test\.ts)\s+\(\d+ tests?[^)]*\)\s+(?<amount>\d+(?:\.\d+)?)(?<unit>ms|s)\b/u
const MS_PER_SECOND = 1000
const HALF = 2
const INDENT = '\t'

interface FileTime {
	file: string
	ms: number
}

function file_time_of(line: string): FileTime | undefined {
	const groups = PASSED_FILE_LINE.exec(stripVTControlCharacters(line))?.groups
	if (groups?.['file'] === undefined) return undefined

	const scale = groups['unit'] === 's' ? MS_PER_SECOND : 1

	return { file: groups['file'], ms: Number(groups['amount']) * scale }
}

// One run's test time per file, every shard's log of the run together. A file printed twice (one per
// vitest project) weighs both runs, as it does on its shard.
function parse_logs(logs: ReadonlyArray<string>): Durations {
	const times: Record<string, number> = {}
	const parsed = logs.flatMap((log) => log.split('\n')).map((line) => file_time_of(line))

	for (const time of parsed) {
		if (time !== undefined) times[time.file] = (times[time.file] ?? 0) + time.ms
	}

	return times
}

function median(values: ReadonlyArray<number>): number {
	const sorted = values.toSorted((left, right) => left - right)
	const middle = Math.floor(sorted.length / HALF)
	const upper = sorted[middle] ?? 0

	if (sorted.length % HALF === 1) return upper

	return ((sorted[middle - 1] ?? upper) + upper) / HALF
}

// Each file's median over the runs that timed it, in whole milliseconds, sorted by path — a file no
// run timed is left out, so the record holds only files the suite still runs.
function median_record(runs: ReadonlyArray<Durations>): Durations {
	const files = [...new Set(runs.flatMap((run) => Object.keys(run)))].toSorted((left, right) =>
		left.localeCompare(right),
	)

	return Object.fromEntries(
		files.map((file) => {
			const times = runs.map((run) => run[file]).filter((time) => time !== undefined)

			return [file, Math.round(median(times))]
		}),
	)
}

function format_record(record: Durations): string {
	return `${JSON.stringify(record, undefined, INDENT)}\n`
}

const ci_unit_durations = { file_time_of, format_record, median, median_record, parse_logs }

export { ci_unit_durations }
