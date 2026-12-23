import path from 'node:path'
import { review_record_pinned } from '#scripts/review/review-record-pinned'
import { test_related_deferred } from '#scripts/test/test-related-deferred'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { check_related, type CheckResult } from './check-related'
import { check_related_pinned } from './check-related-pinned'
import { check_related_section } from './check-related-section'

// The live branch's lane:plan record never reaches these runs.
vi.mock('./check-related-unplanned', () => ({
	check_related_unplanned: { notice: async () => undefined },
}))
// No green record is read from or written over the live tree.
vi.mock('./check-related-reuse', () => ({
	check_related_reuse: {
		read_tree: async () => ({ files: {}, base: undefined }),
		record: async () => undefined,
		reusable: async () => new Set(),
	},
}))

const make_directory = temporary_directory('suite')
const scratch = make_directory('check-related-section-test-')
const LOG_TARGET = path.join(scratch, 'check-related.log')
const TEST_COMMAND = 'test:related'
const LINE_COUNT = 60
const PASSED_DROPPED_LINE = '… 55 earlier line(s) in the log'
const FIRST_LINE = '\nline 1\n'
// The size past which Claude Code saves a tool result instead of showing it (`BASH_MAX_OUTPUT_LENGTH`).
const TOOL_RESULT_BYTES = 8000
// joshuafolkken/kit#5168: large related suites must leave a readable verdict in the tool result.
const RELATED_FILE_COUNT = 877

function numbered_output(count: number): string {
	return Array.from({ length: count }, (_value, index) => `line ${String(index + 1)}`).join('\n')
}

function result_of(exit_code: number, output = numbered_output(LINE_COUNT)): CheckResult {
	return { command: TEST_COMMAND, exit_code, output }
}

function body_lines(section: string): Array<string> {
	return section.trimEnd().split('\n').slice(2)
}

function vitest_output(): string {
	const files = Array.from(
		{ length: RELATED_FILE_COUNT },
		(_value, index) =>
			` ✓ scripts/area-${String(index)}/some-module-${String(index)}.test.ts (12 tests) 34ms`,
	)

	return [...files, '', ' Test Files  877 passed (877)', '      Tests  9000 passed (9000)'].join(
		'\n',
	)
}

function report_size(results: ReadonlyArray<CheckResult>): number {
	const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

	check_related.report_results(results, { log_target: LOG_TARGET })

	return Buffer.byteLength(write.mock.calls.map(([chunk]) => String(chunk)).join(''))
}

async function long_check(command: string): Promise<CheckResult> {
	return { command, exit_code: 0, output: numbered_output(LINE_COUNT) }
}

async function run_all_report(is_full: boolean): Promise<string> {
	const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

	vi.spyOn(review_record_pinned, 'restart_in_lane').mockResolvedValue(false)
	vi.spyOn(check_related_pinned, 'notice').mockResolvedValue(undefined)
	await check_related.run_all(scratch, long_check, is_full)

	return write.mock.calls.map(([chunk]) => String(chunk)).join('')
}

afterEach(() => {
	vi.restoreAllMocks()
})

// joshuafolkken/kit#5204: a whole `test:related` output went past the tool result's size limit.
describe('check_related_section.format_section', () => {
	it('prints the last 5 lines of a passed check under the count left out', () => {
		const section = check_related_section.format_section(result_of(0))

		expect(body_lines(section)).toStrictEqual([
			PASSED_DROPPED_LINE,
			'line 56',
			'line 57',
			'line 58',
			'line 59',
			'line 60',
		])
	})

	it('prints the last 40 lines of a failed check', () => {
		const lines = body_lines(check_related_section.format_section(result_of(1)))

		expect(lines).toHaveLength(check_related_section.FAILED_TAIL_LINES + 1)
		expect(lines.slice(0, 2)).toStrictEqual(['… 20 earlier line(s) in the log', 'line 21'])
	})

	it('prints a short output whole, with no count line', () => {
		expect(check_related_section.format_section(result_of(0, 'one\ntwo'))).toBe(
			'\n=== test:related: passed ===\none\ntwo\n',
		)
	})

	it('prints the whole output when --full is asked', () => {
		const output = numbered_output(LINE_COUNT)

		expect(check_related_section.format_section(result_of(0, output), true)).toBe(
			`\n=== test:related: passed ===\n${output}\n`,
		)
	})

	it('prints the header alone for an empty output', () => {
		expect(check_related_section.format_section(result_of(1, ''))).toBe(
			'\n=== test:related: failed (1) ===\n',
		)
	})
})

// joshuafolkken/kit#10077: the cap's line prints long before the 5-line tail of a passed section.
describe('check_related_section.deferred_notice', () => {
	const CAP_LINE = `test:related: 3 related test file(s) ${test_related_deferred.DEFERRED_MARK}`

	it('keeps the cap line from a passed output longer than the tail', () => {
		const output = `${CAP_LINE}\n${numbered_output(LINE_COUNT)}`

		expect(check_related_section.deferred_notice([result_of(0, output)])).toBe(CAP_LINE)
	})

	it('returns the note of a reused record', () => {
		expect(check_related_section.deferred_notice([], CAP_LINE)).toBe(CAP_LINE)
	})

	it('says nothing when no line carries the mark', () => {
		expect(check_related_section.deferred_notice([result_of(0)])).toBeUndefined()
	})
})

describe('check_related_section.result_status', () => {
	it('heads a check that was never started not run, not failed', () => {
		const section = check_related_section.format_section({ ...result_of(1, 'x'), is_skipped: true })

		expect(section).toBe('\n=== test:related: not run ===\nx\n')
	})
})

describe('check_related_section.is_full_requested', () => {
	it('answers true only when the arguments carry --full', () => {
		expect(check_related_section.is_full_requested(['node', 'script', '--full'])).toBe(true)
		expect(check_related_section.is_full_requested(['node', 'script'])).toBe(false)
	})
})

describe('check_related.report_results size', () => {
	it('keeps a report with an 877-file test:related inside one tool result', () => {
		const results = check_related.CHECKS.map((command): CheckResult => ({
			command,
			exit_code: 0,
			output: command === TEST_COMMAND ? vitest_output() : `${command} output`,
		}))

		expect(report_size(results)).toBeLessThan(TOOL_RESULT_BYTES)
	})
})

describe('check_related.run_all --full', () => {
	it('prints each whole output when --full is asked', async () => {
		const report = await run_all_report(true)

		expect(report).toContain(FIRST_LINE)
		expect(report).not.toContain('earlier line(s)')
	})

	it('prints each tail otherwise', async () => {
		const report = await run_all_report(false)

		expect(report).not.toContain(FIRST_LINE)
		expect(report).toContain(PASSED_DROPPED_LINE)
	})
})
