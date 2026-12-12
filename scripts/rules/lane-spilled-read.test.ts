import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { HookContext } from '#scripts/hooks/hook-context'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { delivered_rules } from './delivered-rules'
import { lane_spilled_read } from './lane-spilled-read'

// joshuafolkken/kit#5040: a lane child reading a spilled Bash result back whole put the largest single
// result of a cut session into its context. **Both directions matter**: a row silent in a lane leaves
// the spill read whole, and one that fires on a narrowed read or outside a lane takes a needed read away.

const RULE_ID = 'lane-spilled-read'
const SPILLED =
	'/Users/someone/.claude/projects/-Users-someone-kit-lanes-5040/session/tool-results/b3mcr32i7.txt'
const SOURCE = '/Users/someone/kit/scripts/rules/delivered-rules.ts'
const PAGE = 40
const SPILL_LINE_BYTES = 100
const SPILL_LINES = 200
const is_lane_child: HookContext = hook_context_fixture.of('/lanes/5040', {})
const is_not_lane_child: HookContext = hook_context_fixture.of('/person', {})

beforeEach(() => {
	vi.spyOn(lane_child_marker, 'is_child_of').mockImplementation(
		(directory) => directory === is_lane_child.cwd,
	)
})

afterEach(() => {
	vi.restoreAllMocks()
})

function read_of(file_path: string, page: Record<string, number> = {}): GuardedCall {
	return { name: 'Read', input: { file_path, ...page } }
}

const WHOLE_SPILL = read_of(SPILLED)
const LIMITED_SPILL = read_of(SPILLED, { limit: PAGE })
const OFFSET_SPILL = read_of(SPILLED, { offset: PAGE })
const GREP_SPILL: GuardedCall = { name: 'Bash', input: { command: `grep -n entry ${SPILLED}` } }

describe('lane_spilled_read.is_whole_spilled_read', () => {
	it("refuses a lane child's whole Read of a spilled result", () => {
		expect(lane_spilled_read.is_whole_spilled_read(WHOLE_SPILL, is_lane_child)).toBe(true)
	})

	it.each([
		['a limit', LIMITED_SPILL],
		['an offset', OFFSET_SPILL],
		['another file', read_of(SOURCE)],
		['a grep over the spill', GREP_SPILL],
		['an input that is not a record', { name: 'Read', input: SPILLED }],
	])('passes a lane child reading with %s', (_label, call) => {
		expect(lane_spilled_read.is_whole_spilled_read(call, is_lane_child)).toBe(false)
	})

	it('passes the same whole read outside a lane child', () => {
		expect(lane_spilled_read.is_whole_spilled_read(WHOLE_SPILL, is_not_lane_child)).toBe(false)
	})
})

describe('the row rule:value scores', () => {
	it('reaches every Read of a spilled result, whole or narrowed', () => {
		expect(lane_spilled_read.reaches_spilled_result(WHOLE_SPILL)).toBe(true)
		expect(lane_spilled_read.reaches_spilled_result(LIMITED_SPILL)).toBe(true)
		expect(lane_spilled_read.reaches_spilled_result(read_of(SOURCE))).toBe(false)
	})

	it('counts a narrowed Read as kept and a whole one as not', () => {
		expect(lane_spilled_read.keeps_narrowed_read(LIMITED_SPILL)).toBe(true)
		expect(lane_spilled_read.keeps_narrowed_read(WHOLE_SPILL)).toBe(false)
	})

	it('is one delivered row that declares both compliance tests and refuses every occurrence', () => {
		const rows = delivered_rules.DELIVERED_RULES.filter((rule) => rule.id === RULE_ID)

		expect(rows).toHaveLength(1)
		expect(rows[0]?.keeps).toBeDefined()
		expect(rows[0]?.reaches).toBeDefined()
		expect(lane_spilled_read.ROW.decide()).toBe(true)
	})

	it('hands over the narrowed read in its refusal', () => {
		expect(lane_spilled_read.LANE_SPILLED_READ_REASON).toContain('grep -n')
		expect(lane_spilled_read.LANE_SPILLED_READ_REASON).toContain('sed -n')
	})
})

// joshuafolkken/kit#9535: the whole read is given a `limit` in place of the refusal.
const SPILL_DIRECTORY = path.join(
	temporary_directory('suite')('lane-spilled-read-'),
	'tool-results',
)
const SPILL_LINE = `${'x'.repeat(SPILL_LINE_BYTES - 1)}\n`

function spill_on_disk(): string {
	mkdirSync(SPILL_DIRECTORY, { recursive: true })
	const target = path.join(SPILL_DIRECTORY, 'b3mcr32i7.txt')

	writeFileSync(target, SPILL_LINE.repeat(SPILL_LINES))

	return target
}

function no_tail(): string {
	return ''
}

describe('lane_spilled_read.spilled_read_input — the rewrite', () => {
	it("gives a lane child's whole Read of a spilled result the lines that fit in 4 KB", () => {
		const target = spill_on_disk()
		const limit = Math.floor(lane_spilled_read.SPILL_READ_BYTES / SPILL_LINE_BYTES)
		const rewritten = lane_spilled_read.spilled_read_input(read_of(target), no_tail, is_lane_child)

		expect(rewritten).toStrictEqual({ file_path: target, limit })
	})

	it.each([
		['a paginated Read in a lane child', { limit: PAGE }, is_lane_child],
		['a whole Read outside a lane child', {}, is_not_lane_child],
	])('leaves %s', (_label, page, context) => {
		const call = read_of(spill_on_disk(), page)

		expect(lane_spilled_read.spilled_read_input(call, no_tail, context)).toBeUndefined()
	})
})
