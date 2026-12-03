import { randomBytes } from 'node:crypto'
import { utimesSync } from 'node:fs'
import { issue_watch } from '#scripts/issue/issue-watch'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_session_broker } from '#scripts/lane/lane-session-broker'
import { observation_ledger_home } from '#scripts/observations/observation-ledger-home'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { review_attest } from './review-attest'
import { review_carried } from './review-carried'
import type { ReviewCheckout } from './review-checkout'
import { review_finding_ledger } from './review-finding-ledger'
import { review_reviewed_tree } from './review-reviewed-tree'
import { review_round } from './review-round'
import { review_stamps } from './review-stamps'

// Every record is keyed on a random fake root, so no case touches the run executing this suite.

const ISSUE = 42
const OTHER_ISSUE = 43
const DATE = '2026-11-30'
const LATER_DATE = '2026-12-01'
const BEFORE_BRIEF = '2020-01-01T00:00:00.000Z'
const AFTER_CARRY = '2020-01-01T00:00:01.000Z'
const AFTER_BRIEF = '2999-01-01T00:00:00.000Z'
const AFTER_OPEN = new Date('2100-01-01T00:00:00.000Z')
const FIXED = 'fixed bug-risks:high:a.ts:1'
const FALSE_POSITIVE = 'false-positive tests:medium:b.ts:2'
const BOUNDARY = review_finding_ledger.round_line(DATE, ISSUE)
const CLEAN = review_finding_ledger.zero_round_line(LATER_DATE, ISSUE)
const FIXED_LINE = `- rf:bug-risks | high | a.ts:1 | ${DATE} | #42 | fixed`
const FALSE_POSITIVE_LINE = `- rf:tests | medium | b.ts:2 | ${LATER_DATE} | #42 | false-positive`

function is_recorded(lines: ReadonlyArray<string>, positionals: ReadonlyArray<string>): boolean {
	return review_carried.is_recorded_as(lines.join('\n'), ISSUE, positionals)
}

describe('review_carried.is_recorded_as — the recorded round (ac-ed06e700)', () => {
	it('matches a clean round whatever its date', () => {
		expect(is_recorded([BOUNDARY, CLEAN], [])).toBe(true)
	})

	it('matches the findings in any order and on any date', () => {
		const lines = [BOUNDARY, FALSE_POSITIVE_LINE, FIXED_LINE]

		expect(is_recorded(lines, [FIXED, FALSE_POSITIVE])).toBe(true)
	})

	it("ignores another issue's lines, an interaction round's and a fix round's", () => {
		const others = [
			review_finding_ledger.zero_round_line(DATE, OTHER_ISSUE),
			review_finding_ledger.zero_round_line(DATE, ISSUE, 'interaction'),
			`- rx:1 | ${DATE} | #42`,
		]

		expect(is_recorded([BOUNDARY, FIXED_LINE, ...others], [FIXED])).toBe(true)
	})

	it('reads the latest round alone', () => {
		const lines = [BOUNDARY, FIXED_LINE, BOUNDARY, CLEAN]

		expect(is_recorded(lines, [])).toBe(true)
		expect(is_recorded(lines, [FIXED])).toBe(false)
	})
})

describe('review_carried.is_recorded_as — any other round', () => {
	it.each([
		['a different finding', [FALSE_POSITIVE_LINE], [FIXED]],
		['an extra finding', [FIXED_LINE, FALSE_POSITIVE_LINE], [FIXED]],
		['a missing finding', [FIXED_LINE], [FIXED, FALSE_POSITIVE]],
		['a round never recorded', [], []],
		['a positional review:record refuses', [CLEAN], ['nonsense']],
	])('refuses %s', (_name, lines, positionals) => {
		expect(is_recorded([BOUNDARY, ...lines], positionals)).toBe(false)
	})
})

interface Brief {
	checkout: ReviewCheckout
	nonce: string
	findings: string
}

const state: { brief: Brief } = {
	brief: { checkout: { root: '', branch: '', head: '' }, nonce: '', findings: '' },
}

function spy_reviewed_at(taken_at: string): void {
	vi.spyOn(review_stamps.reviewed_stamp, 'read').mockReturnValue({ taken_at, files: {} })
}

function open_brief(): Brief {
	const root = `/josh-review-carried-test/${randomBytes(8).toString('hex')}`
	const checkout = { root, branch: '42-lane', head: 'c'.repeat(40) }
	const nonce = review_attest.record_target(checkout, root)
	const { findings } = lane_session_broker.review_paths(root, review_attest.REVIEW_SLOT.CODE)

	return { checkout, nonce, findings }
}

async function is_lost(branch = state.brief.checkout.branch): Promise<boolean> {
	const checkout = { ...state.brief.checkout, branch }

	return await review_carried.is_lost_carry(checkout, ISSUE, [FIXED])
}

function set_up_lost_carry(): void {
	state.brief = open_brief()
	spy_reviewed_at(BEFORE_BRIEF)
	vi.spyOn(review_reviewed_tree, 'is_identical_here').mockResolvedValue(true)
	vi.spyOn(observation_ledger_home, 'read').mockResolvedValue(`${BOUNDARY}\n${FIXED_LINE}`)
}

function tear_down(): void {
	review_attest.clear(state.brief.checkout.root)
	stamp_file.remove_stamp(state.brief.findings)
	vi.useRealTimers()
	vi.restoreAllMocks()
}

describe('review_carried.is_lost_carry — the brief that unmarked it (ac-ed06e700)', () => {
	beforeEach(set_up_lost_carry)
	afterEach(tear_down)

	it('is one where nothing answered the brief, without a mark to read', async () => {
		expect(await is_lost()).toBe(true)
		expect(observation_ledger_home.read).toHaveBeenCalledWith(state.brief.checkout.root)
	})

	it.each(['42-lane', 'main'])('is none once a reviewer on %s attested', async (branch) => {
		review_attest.attest(state.brief.nonce, { ...state.brief.checkout, branch })

		expect(await is_lost()).toBe(false)
	})

	it('is none once the reviewer wrote findings', async () => {
		stamp_file.write_text_stamp(state.brief.findings, 'none\n')

		expect(await is_lost()).toBe(false)
	})

	it('is none once findings answered an earlier brief since the carry', async () => {
		stamp_file.write_text_stamp(state.brief.findings, 'none\n')
		vi.setSystemTime(AFTER_BRIEF)
		review_attest.record_target(state.brief.checkout, state.brief.checkout.root)

		expect(await is_lost()).toBe(false)
	})

	it('is none on another branch', async () => {
		expect(await is_lost('43-lane')).toBe(false)
	})
})

// As `review:brief` opens one, then as its callers remove the findings the last brief drew.
function reopen_brief(): void {
	const { checkout, findings } = state.brief

	review_attest.record_target(checkout, checkout.root, review_attest.REVIEW_SLOT.CODE, findings)
	stamp_file.remove_stamp(findings)
}

describe('review_carried.is_lost_carry — a brief opened again (ac-ed06e700)', () => {
	beforeEach(set_up_lost_carry)
	afterEach(tear_down)

	it.each([1, 2])('is none %i brief(s) after an attested one, with no findings', async (count) => {
		review_attest.attest(state.brief.nonce, state.brief.checkout)

		for (let index = 0; index < count; index += 1) reopen_brief()

		expect(await is_lost()).toBe(false)
	})

	it('is none after findings submitted without an attestation were removed', async () => {
		stamp_file.write_text_stamp(state.brief.findings, `${FIXED}\n`)
		// Linux dates a write from a coarse clock, which can trail the brief opened just before it.
		utimesSync(state.brief.findings, AFTER_OPEN, AFTER_OPEN)
		reopen_brief()

		expect(await is_lost()).toBe(false)
	})

	it('is one after an unanswered brief', async () => {
		reopen_brief()

		expect(await is_lost()).toBe(true)
	})

	it('is none on a round-2 brief, whose final round is still due', async () => {
		review_round.record(review_round.SECOND_ROUND, state.brief.checkout.root)

		expect(await is_lost()).toBe(false)
	})
})

function watch(acknowledged_at: string, pending?: string): void {
	vi.spyOn(issue_watch, 'read_record').mockReturnValue({
		issue: String(ISSUE),
		body: '',
		last_comment_id: 0,
		acknowledged_at,
		checked_at: acknowledged_at,
		...(pending !== undefined && { pending }),
	})
}

describe('review_carried.is_lost_carry — an issue update since the carry (ac-ed06e700)', () => {
	beforeEach(set_up_lost_carry)
	afterEach(tear_down)

	it.each([
		['before the brief', AFTER_CARRY],
		['after the brief', AFTER_BRIEF],
	])('is none where one was taken in %s', async (_name, acknowledged_at) => {
		watch(acknowledged_at)

		expect(await is_lost()).toBe(false)
	})

	it('is none where one is unread', async () => {
		watch(BEFORE_BRIEF, 'the body changed')

		expect(await is_lost()).toBe(false)
	})

	it('is one where the last was taken in by the carry', async () => {
		watch(BEFORE_BRIEF)

		expect(await is_lost()).toBe(true)
		expect(issue_watch.read_record).toHaveBeenCalledWith(state.brief.checkout.root)
	})
})

describe('review_carried.is_lost_carry — the records behind it', () => {
	beforeEach(set_up_lost_carry)
	afterEach(tear_down)

	it('is none where the reviewed-tree record follows the brief', async () => {
		spy_reviewed_at(AFTER_BRIEF)

		expect(await is_lost()).toBe(false)
	})

	it('is none without a reviewed-tree record', async () => {
		vi.mocked(review_stamps.reviewed_stamp.read).mockReturnValue(undefined)

		expect(await is_lost()).toBe(false)
	})

	it('is none where the tree or its base moved', async () => {
		vi.mocked(review_reviewed_tree.is_identical_here).mockResolvedValue(false)

		expect(await is_lost()).toBe(false)
	})

	it.each([undefined, `${BOUNDARY}\n${CLEAN}`])('is none on the ledger %j', async (content) => {
		vi.mocked(observation_ledger_home.read).mockResolvedValue(content)

		expect(await is_lost()).toBe(false)
	})
})

describe('review_attest.drop_code', () => {
	beforeEach(set_up_lost_carry)
	afterEach(tear_down)

	it('keeps the interaction contract, which still refuses (ac-1c145de9)', () => {
		const { checkout } = state.brief
		const { INTERACTION } = review_attest.REVIEW_SLOT

		review_attest.record_target(checkout, checkout.root, INTERACTION)
		review_attest.drop_code(checkout.root)

		expect(review_attest.read_pointer(checkout.root)).toBeUndefined()
		expect(review_attest.read_pointer(checkout.root, INTERACTION)).toBeDefined()
		expect(review_attest.check(Date.now(), checkout.root).status).toBe('missing')
	})
})
