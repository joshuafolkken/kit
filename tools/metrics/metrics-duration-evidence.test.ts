import { writeFileSync } from 'node:fs'
import path from 'node:path'
import type { GateEntry } from '#scripts/lane/lane-ledger'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { metrics_duration_evidence } from './metrics-duration-evidence'
import { metrics_duration_probe, type Measurement } from './metrics-duration-probe'
import { metrics_durations } from './metrics-durations'

const baseline_file = path.join(
	temporary_directory('suite')('metrics-duration-evidence-test-'),
	'durations.json',
)
const BASELINE = { gate: 30_440, unit: 1755 }
const FAIL = 1
const LANE = 9182
const OTHER_LANE = 9191
const NOW = '2026-11-30T12:00:00Z'
const FIRST_SLOW_AT = '2026-11-30T09:00:00Z'
const NEXT_DAY = '2026-12-01T12:00:00Z'
const WARNING = 'josh metrics: warning — too few of the counted gates'
const FAST_MS = 27_000
const SLOW_MS = 40_000
const UNIT_MS = 1000

function gate(at: string, elapsed_ms: number, unit_ms: number, issue: number): GateEntry {
	return { kind: 'gate', at, elapsed_ms, unit_ms, issue, is_passed: true, external_cores: 0 }
}

// The gates `fullrun #9182` was failed on: the median is #9191's, a day old.
const OLDER_GATES = [
	gate('2026-11-27T07:41:00Z', 242_900, 1400, 9084),
	gate('2026-11-29T06:43:00Z', 63_022, 1800, OTHER_LANE),
	gate('2026-11-29T18:38:00Z', FAST_MS, 1100, 9214),
	gate('2026-11-29T19:37:00Z', 27_200, 25_900, 9222),
]
const FIRST_GATE = gate('2026-11-30T11:04:00Z', 270_200, 47_400, LANE)
const REPORTED = [...OLDER_GATES, FIRST_GATE]
const REPORTED_COLD = [
	...OLDER_GATES,
	{
		...FIRST_GATE,
		checks: [{ label: 'lint', elapsed_ms: 264_700, is_passed: true, is_cold: true }],
	},
]

// Five warm hourly gates, the last three past the tolerance, the newest in `issue`'s lane.
function slowdown(issue: number): ReadonlyArray<GateEntry> {
	return [
		gate('2026-11-30T07:00:00Z', FAST_MS, UNIT_MS, OTHER_LANE),
		gate('2026-11-30T08:00:00Z', FAST_MS, UNIT_MS, OTHER_LANE),
		gate(FIRST_SLOW_AT, SLOW_MS, UNIT_MS, OTHER_LANE),
		gate('2026-11-30T10:00:00Z', SLOW_MS, UNIT_MS, OTHER_LANE),
		gate('2026-11-30T11:00:00Z', SLOW_MS, UNIT_MS, issue),
	]
}

function measurement(
	entries: ReadonlyArray<GateEntry>,
	issue: number | undefined = LANE,
	now = NOW,
): Measurement {
	return {
		durations: metrics_durations.from_ledger(entries),
		samples: metrics_durations.counted_samples(entries),
		is_busy: false,
		is_startup_busy: false,
		now_ms: Date.parse(now),
		issue,
	}
}

function check(measured: Measurement): number {
	return metrics_duration_probe.check(baseline_file, measured)
}

function printed(): string {
	return vi
		.mocked(process.stderr.write)
		.mock.calls.map(([text]) => String(text))
		.join('')
}

beforeEach(() => {
	writeFileSync(baseline_file, JSON.stringify(BASELINE))
	vi.spyOn(process.stderr, 'write').mockReturnValue(true)
})

describe('metrics_duration_probe.check — the gates #9182 failed on', () => {
	it('warns and passes on them as recorded (ac-76988cb4)', () => {
		expect(check(measurement(REPORTED))).toBe(0)
		expect(printed()).toContain(WARNING)
	})

	it('measures nothing once the cold gate is left out (ac-76988cb4)', () => {
		expect(metrics_durations.counted_samples(REPORTED_COLD)).toStrictEqual([])
		expect(check(measurement(REPORTED_COLD))).toBe(0)
		expect(printed()).toBe('')
	})
})

describe('metrics_duration_probe.check — a real slowdown', () => {
	it('fails on three fresh warm gates over the baseline, one in this lane (ac-790972d8)', () => {
		const measured = measurement(slowdown(LANE))

		expect(check(measured)).toBe(FAIL)
		expect(printed()).not.toContain(WARNING)
	})

	it('warns where every slow gate is another lane’s', () => {
		const measured = measurement(slowdown(OTHER_LANE))

		expect(check(measured)).toBe(0)
		expect(printed()).toContain(WARNING)
	})

	it('warns where only two of three slow gates are fresh, one in this lane', () => {
		const fresh = slowdown(LANE).filter((row) => row.at !== FIRST_SLOW_AT)
		const day_old = gate('2026-11-29T09:00:00Z', SLOW_MS, UNIT_MS, OTHER_LANE)

		expect(check(measurement([day_old, ...fresh]))).toBe(0)
		expect(printed()).toContain(WARNING)
	})

	it('fails on any lane’s slow gates outside a lane', () => {
		const measured = { ...measurement(slowdown(OTHER_LANE)), issue: undefined }

		expect(check(measured)).toBe(FAIL)
	})

	it('warns where this lane’s slow gates are a day old', () => {
		const measured = measurement(slowdown(LANE), LANE, NEXT_DAY)

		expect(check(measured)).toBe(0)
		expect(printed()).toContain(WARNING)
	})
})

describe('metrics_duration_probe.check — what it prints', () => {
	it('lists the counted gates and marks the median in the warning (ac-c4417607)', () => {
		check(measurement(REPORTED))

		for (const row of REPORTED) expect(printed()).toContain(`#${String(row.issue)}  ${row.at}`)

		expect(printed()).toContain(
			'#9191  2026-11-29T06:43:00Z  gate 63.0s · unit 1.8s  ← median gate, unit',
		)
	})

	it('lists the counted gates and marks the median in the failure (ac-c4417607)', () => {
		const rows = slowdown(LANE)

		check(measurement(rows))

		for (const row of rows) expect(printed()).toContain(`#${String(row.issue)}  ${row.at}`)

		expect(printed()).toContain(
			'#9182  2026-11-30T11:00:00Z  gate 40.0s · unit 1.0s  ← median gate, unit',
		)
	})

	it('names the step that adds a counted gate (ac-f83bd70e)', () => {
		check(measurement(REPORTED))

		expect(printed()).toContain('A gate counts when it ran every check')
		expect(printed()).toContain('after changing the code, run pnpm josh gate --force')
		expect(printed()).toContain('On an unchanged tree the unit check runs no test')
		expect(printed()).not.toContain('rerun the gate')
	})
})

describe('metrics_duration_evidence.is_proven', () => {
	it('needs no counted gate for a startup', () => {
		const change = { name: 'josh_startup', baseline: 1, current: 2 }

		expect(metrics_duration_evidence.is_proven(change, measurement([]))).toBe(true)
	})
})
