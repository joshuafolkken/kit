import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Filing } from './issue-file-pass'
import { issue_held_wip, type SettlePorts } from './issue-held-wip'
import { SPLIT_ROUTE_LABEL } from './issue-labels'

// joshuafolkken/kit#9304: a `new` filing under held wip branches waits on each branch's taker.

const live = vi.hoisted(() => ({
	record: vi.fn(async () => 'recorded'),
	add_label: vi.fn(async () => true),
}))

vi.mock('#scripts/epic/epic-blocked-by', () => ({ epic_blocked_by: { record: live.record } }))
vi.mock('#scripts/gh/git-gh-issue-write', () => ({
	git_gh_issue_write: { issue_add_label: live.add_label },
}))

const AUTO_OK = 'auto-ok'
const ENHANCEMENT = 'enhancement'
const LABELS = [ENHANCEMENT, AUTO_OK]
const ISSUE = '9400'
const URL = `https://github.com/joshuafolkken/kit/issues/${ISSUE}`
const HELD_ENV = 'wip/a#9216 wip/b#9217'
const REPOSITORY = 'joshuafolkken/kit'
const OTHER_REPOSITORY = 'someone/else'
const ORPHAN_ENV = 'wip/a#9216 wip/b'

interface Recorder {
	ports: SettlePorts
	lines: Array<string>
	labels: Array<string>
	record: ReturnType<typeof vi.fn<SettlePorts['record']>>
}

function recorder(is_failing = false): Recorder {
	const lines: Array<string> = []
	const labels: Array<string> = []
	const record = vi.fn<SettlePorts['record']>(async () => {
		if (is_failing) throw new Error('declaration locked')

		return 'recorded'
	})

	const add_label = vi.fn<SettlePorts['add_label']>(async (_issue, label) => {
		labels.push(label)

		return true
	})

	const write = vi.fn<SettlePorts['write']>((line) => {
		lines.push(line)
	})

	return { ports: { record, add_label, write }, lines, labels, record }
}

function filing_in(target: string, args: Partial<Filing['args']> = {}): Filing {
	// eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- only the repositories and the side-filing args are read
	return { target, current: REPOSITORY, args } as Filing
}

async function settled(
	environment: string,
	labels: ReadonlyArray<string>,
	fake: Recorder,
): Promise<void> {
	await issue_held_wip.settle(
		ISSUE,
		labels,
		issue_held_wip.from_environment(environment),
		fake.ports,
	)
}

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('issue_held_wip environment round trip', () => {
	it('writes and reads branches with and without a taker', () => {
		const held = [{ branch: 'wip/a', taker: '9216' }, { branch: 'wip/b' }]
		const value = issue_held_wip.to_environment(held)

		expect(value).toBe(ORPHAN_ENV)
		expect(issue_held_wip.from_environment(value)).toStrictEqual(held)
	})

	it('reads no branches without the variable', () => {
		expect(issue_held_wip.from_environment('')).toStrictEqual([])
	})
})

describe('issue_held_wip.creation_labels', () => {
	it('withholds auto-ok while a branch is held', () => {
		const labels = issue_held_wip.creation_labels(LABELS, [{ branch: 'wip/a' }])

		expect(labels).toStrictEqual([ENHANCEMENT])
	})

	it('keeps the labels when nothing is held', () => {
		expect(issue_held_wip.creation_labels(LABELS, [])).toBe(LABELS)
	})
})

describe('issue_held_wip.settle', () => {
	it('records each taker once, then restores auto-ok', async () => {
		const fake = recorder()

		await settled('wip/a#9216 wip/b#9216 wip/c#9217', LABELS, fake)

		expect(fake.record.mock.calls).toStrictEqual([
			[ISSUE, '9216'],
			[ISSUE, '9217'],
		])
		expect(fake.labels).toStrictEqual([AUTO_OK])
	})

	it('withholds auto-ok while a branch has no taker', async () => {
		const fake = recorder()

		await settled(ORPHAN_ENV, LABELS, fake)

		expect(fake.record).toHaveBeenCalledWith(ISSUE, '9216')
		expect(fake.labels).toStrictEqual([])
		expect(fake.lines.join('\n')).toContain('wip/b is unfinished and no open Issue takes it in')
	})

	it('withholds auto-ok when a blocker could not be recorded', async () => {
		const fake = recorder(true)

		await settled(HELD_ENV, LABELS, fake)

		expect(fake.labels).toStrictEqual([])
		expect(fake.lines.join('\n')).toContain('a held wip blocker was not recorded')
	})

	it('adds no auto-ok the pass did not decide', async () => {
		const fake = recorder()

		await settled(HELD_ENV, [ENHANCEMENT], fake)

		expect(fake.record).toHaveBeenCalledTimes(2)
		expect(fake.labels).toStrictEqual([])
	})
})

describe('issue_held_wip.permits_auto_ok', () => {
	it('permits auto-ok when nothing is held, recording nothing', async () => {
		const fake = recorder()

		expect(await issue_held_wip.permits_auto_ok(ISSUE, [], fake.ports)).toBe(true)
		expect(fake.record).not.toHaveBeenCalled()
	})

	it.each([
		['a branch has no taker', ORPHAN_ENV, false],
		['a blocker was not recorded', HELD_ENV, true],
	])('refuses auto-ok when %s', async (_name, environment, is_failing) => {
		const fake = recorder(is_failing)
		const held = issue_held_wip.from_environment(environment)

		expect(await issue_held_wip.permits_auto_ok(ISSUE, held, fake.ports)).toBe(false)
		expect(fake.lines.join('\n')).toContain('auto-ok: not applied')
	})
})

describe('issue_held_wip.settle live ports', () => {
	it('records a relation-only blocker through the live ports', async () => {
		vi.spyOn(console, 'info').mockImplementation(() => undefined)

		await issue_held_wip.settle(ISSUE, LABELS, [{ branch: 'wip/a', taker: '9216' }])

		expect(live.record).toHaveBeenCalledWith({
			issue: ISSUE,
			prerequisite: '9216',
			is_relation_only: true,
		})
		expect(live.add_label).toHaveBeenCalledWith(ISSUE, AUTO_OK)
	})
})

describe('issue_held_wip.created', () => {
	it('creates without auto-ok and settles the filed Issue', async () => {
		vi.stubEnv(issue_held_wip.ENVIRONMENT_KEY, HELD_ENV)
		const fake = recorder()
		const create = vi.fn(async () => URL)
		const filing = filing_in(REPOSITORY)

		expect(await issue_held_wip.created(filing, LABELS, create, fake.ports)).toBe(URL)
		expect(create).toHaveBeenCalledWith(filing, [ENHANCEMENT])
		expect(fake.labels).toStrictEqual([AUTO_OK])
	})

	it('holds nothing on a filing into another repository', async () => {
		vi.stubEnv(issue_held_wip.ENVIRONMENT_KEY, HELD_ENV)
		const fake = recorder()
		const create = vi.fn(async () => URL)
		const filing = filing_in(OTHER_REPOSITORY)

		await issue_held_wip.created(filing, LABELS, create, fake.ports)

		expect(create).toHaveBeenCalledWith(filing, LABELS)
		expect(fake.record).not.toHaveBeenCalled()
	})

	it('settles nothing when the create failed', async () => {
		vi.stubEnv(issue_held_wip.ENVIRONMENT_KEY, HELD_ENV)
		const fake = recorder()

		await issue_held_wip.created(filing_in(REPOSITORY), LABELS, async () => undefined, fake.ports)

		expect(fake.record).not.toHaveBeenCalled()
	})
})

describe('issue_held_wip.created side filings', () => {
	it.each([
		['a --found-during follow-up', { found_during: '9300' }],
		['a split child', { route: SPLIT_ROUTE_LABEL }],
	])('holds nothing on %s filed beside the hand-off Issue', async (_name, args) => {
		vi.stubEnv(issue_held_wip.ENVIRONMENT_KEY, HELD_ENV)
		const fake = recorder()
		const create = vi.fn(async () => URL)
		const filing = filing_in(REPOSITORY, args)

		await issue_held_wip.created(filing, LABELS, create, fake.ports)

		expect(create).toHaveBeenCalledWith(filing, LABELS)
		expect(fake.record).not.toHaveBeenCalled()
	})
})
