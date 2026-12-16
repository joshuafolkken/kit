import { auto_ok_kickoff_fixture } from '#scripts/auto-ok/auto-ok-kickoff-fixture'
import { describe, expect, it } from 'vitest'
import { issue_file, type FileArguments } from './issue-file'
import { AUTO_OK_LABEL, RUN_LANE_LABEL, RUN_MANUAL_LABEL, RUN_SOLO_LABEL } from './issue-labels'

// joshuafolkken/kit#2808: the decisions `josh issue:file` makes before it sends anything — the
// arguments it accepts, the labels one create call carries, the `## Origin` a cross-repository filing
// owes, and which duplicate candidates still hold the filing.

const TITLE = 'Add a command that files an Issue'
const BODY_FILE = 'body.md'
const HERE = 'joshuafolkken/kit'
const THERE = 'joshuafolkken/app-kit'
const ENHANCEMENT_BODY = '## 背景\n\n- 種別: 非不具合\n- 目的: 機能追加\n'
const DUPLICATE_A = 2801
const DUPLICATE_B = 2795
const WITH_ORIGIN = { distinct: [DUPLICATE_A], found_during: String(DUPLICATE_B) }
const BODY_FLAG = '--body-file'
const ROUTE_FLAG = '--route'
const DISTINCT_FLAG = '--distinct'
const FOUND_DURING_FLAG = '--found-during'
const EPIC = 'epic'
const TIER_A = 'route:tier-a'
const FILED = [TITLE, BODY_FLAG, BODY_FILE]
const DEFECT_FLAG = '--defect'
const VERIFICATION_FLAG = '--verification'
const EVERY_RUN_FLAG = '--every-run'
const REFUSES = 'refuses %s'

function args_of(overrides: Partial<FileArguments> = {}): FileArguments {
	return {
		answers: { defect: undefined, verification: undefined, 'every-run': undefined },
		title: TITLE,
		body_file: BODY_FILE,
		route: undefined,
		labels: [],
		handoff_problem: undefined,
		repo: undefined,
		distinct: [],
		found_during: undefined,
		is_over_cap: false,
		is_auto_ok_opted_out: false,
		is_release: false,
		is_blocking_finder: false,
		is_check: false,
		is_prepared: false,
		...overrides,
	}
}

describe('issue_file.parse — the arguments a filing owes', () => {
	it('reads the title and body file', () => {
		expect(issue_file.parse(FILED)).toStrictEqual(args_of())
	})

	it('reads the route, extra labels, target repository and distinct candidates', () => {
		const distinct = `${String(DUPLICATE_A)},#${String(DUPLICATE_B)}`
		const argv = [...FILED, ROUTE_FLAG, 'tier-a', '--label', EPIC]
		const parsed = issue_file.parse([...argv, '--repo', THERE, DISTINCT_FLAG, distinct])
		const expected = { route: TIER_A, labels: [EPIC], repo: THERE }

		expect(parsed).toStrictEqual(args_of({ ...expected, distinct: [DUPLICATE_A, DUPLICATE_B] }))
	})

	it.each<[string, Partial<FileArguments>]>([
		['--over-cap', { is_over_cap: true }],
		['--no-auto-ok', { is_auto_ok_opted_out: true }],
		['--release', { is_release: true }],
		['--blocks-finder', { is_blocking_finder: true }],
		['--check', { is_check: true }],
		['--prepare', { is_prepared: true }],
	])('reads %s', (flag, expected) => {
		expect(issue_file.parse([...FILED, flag])).toStrictEqual(args_of(expected))
	})

	it.each([
		['no body file', [TITLE]],
		['no title', [BODY_FLAG, BODY_FILE]],
		['an unknown route', [...FILED, ROUTE_FLAG, 'x']],
		['a malformed distinct', [...FILED, DISTINCT_FLAG, 'x']],
		['an unknown flag', [...FILED, '--nope']],
	])(REFUSES, (_label, argv) => {
		expect(issue_file.parse(argv)).toBeUndefined()
	})
})

describe('issue_file.parse — solo evidence', () => {
	it('reads the three solo answers', () => {
		const parsed = issue_file.parse([
			...FILED,
			DEFECT_FLAG,
			'yes',
			VERIFICATION_FLAG,
			'yes',
			EVERY_RUN_FLAG,
			'yes',
		])

		expect(parsed?.answers).toStrictEqual({
			defect: 'yes',
			verification: 'yes',
			'every-run': 'yes',
		})
	})
	it.each([
		[],
		[DEFECT_FLAG, 'yes', VERIFICATION_FLAG, 'yes'],
		[DEFECT_FLAG, 'no', VERIFICATION_FLAG, 'yes', EVERY_RUN_FLAG, 'yes'],
		[DEFECT_FLAG, 'yes', VERIFICATION_FLAG, 'unknown', EVERY_RUN_FLAG, 'yes'],
		[DEFECT_FLAG, 'yes', VERIFICATION_FLAG, 'yes', EVERY_RUN_FLAG, 'no'],
		[DEFECT_FLAG, 'invalid', VERIFICATION_FLAG, 'yes', EVERY_RUN_FLAG, 'yes'],
	])('refuses %j', (...answers) => {
		expect(issue_file.parse([...FILED, '--label', 'run:solo', ...answers])).toBeUndefined()
	})
})

// joshuafolkken/kit#4750: the origin the filing cap counts against.
describe('issue_file.parse — the originating work item', () => {
	it.each(['3423', '#3423'])('reads --found-during %s as the issue number', (value) => {
		const parsed = issue_file.parse([...FILED, FOUND_DURING_FLAG, value])

		expect(parsed).toStrictEqual(args_of({ found_during: '3423' }))
	})

	it.each([
		['a malformed found-during', [...FILED, FOUND_DURING_FLAG, 'x']],
		['a found-during naming two issues', [...FILED, FOUND_DURING_FLAG, '1,2']],
	])(REFUSES, (_label, argv) => {
		expect(issue_file.parse(argv)).toBeUndefined()
	})
})

// joshuafolkken/kit#3853: auto-ok is judged by the criteria whoever asked, so `--requested` is gone.
describe('issue_file.parse — a filing a person requested', () => {
	it('refuses the retired --requested', () => {
		expect(issue_file.parse([...FILED, '--requested'])).toBeUndefined()
	})
})

// joshuafolkken/kit#4108: nothing reads a depth label, so `--depth` is gone and none is applied.
describe('issue_file.parse — the retired depth label', () => {
	it('refuses the retired --depth', () => {
		expect(issue_file.parse([...FILED, '--depth', '1'])).toBeUndefined()
	})

	it('applies no depth label', () => {
		const labels = issue_file.labels_of(args_of({ route: TIER_A }), ENHANCEMENT_BODY, true)

		expect(labels.filter((label) => label.startsWith('depth:'))).toStrictEqual([])
	})
})

describe('issue_file.labels_of — every label in one create call', () => {
	it('carries the route, the declared classification and the extra labels', () => {
		const args = args_of({ route: TIER_A, labels: [EPIC] })

		expect(issue_file.labels_of(args, ENHANCEMENT_BODY)).toStrictEqual([
			TIER_A,
			EPIC,
			'enhancement',
		])
	})

	it('does not repeat a classification label already given', () => {
		const args = args_of({ labels: ['Enhancement'] })

		expect(issue_file.labels_of(args, ENHANCEMENT_BODY)).toStrictEqual(['Enhancement'])
	})

	it('drops a classification label the body does not declare', () => {
		const args = args_of({ labels: ['Bug', EPIC] })

		expect(issue_file.labels_of(args, ENHANCEMENT_BODY)).toStrictEqual([EPIC, 'enhancement'])
	})
})

// joshuafolkken/kit#9234: a filing the user kept from backlogrun is one they start, and no other is.
describe('issue_file.labels_of — who starts the filing', () => {
	const PROHIBITED_BODY = `${ENHANCEMENT_BODY}${auto_ok_kickoff_fixture.user_prohibition()}`
	const OPTED_OUT = args_of({ is_auto_ok_opted_out: true })

	it('adds run:manual to an opt-out that records the prohibition', () => {
		expect(issue_file.labels_of(OPTED_OUT, PROHIBITED_BODY)).toContain(RUN_MANUAL_LABEL)
	})

	it.each([
		['an opt-out without the prohibition', OPTED_OUT, ENHANCEMENT_BODY],
		['a prohibition without the opt-out', args_of(), PROHIBITED_BODY],
		['an ordinary filing', args_of(), ENHANCEMENT_BODY],
	])('does not add run:manual to %s', (_label, args, body) => {
		expect(issue_file.labels_of(args, body)).not.toContain(RUN_MANUAL_LABEL)
	})

	it.each([RUN_LANE_LABEL, RUN_SOLO_LABEL])('keeps %s and drops a typed auto-ok', (label) => {
		const args = args_of({ labels: [RUN_MANUAL_LABEL, label, AUTO_OK_LABEL] })

		expect(issue_file.labels_of(args, ENHANCEMENT_BODY)).toStrictEqual([
			RUN_MANUAL_LABEL,
			label,
			'enhancement',
		])
	})
})

// joshuafolkken/kit#4079: a body whose start time is still ahead is filed with `not-before`.
describe('issue_file.labels_of — a filing that declares a start time', () => {
	it.each([
		['ahead', '2999-01-01T00:00Z', ['enhancement', 'not-before']],
		['past', '2000-01-01T00:00Z', ['enhancement']],
	])('carries not-before only for a time %s', (_label, date, expected) => {
		const body = `${ENHANCEMENT_BODY}- 実施可能日: ${date}\n`

		expect(issue_file.labels_of(args_of(), body)).toStrictEqual(expected)
	})
})

// joshuafolkken/kit#4383: the body's priority declaration becomes its label; a typed one wins.
describe('issue_file.labels_of — a filing that declares a priority', () => {
	const CRITICAL = 'priority:critical'
	const urgent = `${ENHANCEMENT_BODY}- 優先度: 緊急（条件 1）\n`

	it('carries the declared priority label', () => {
		expect(issue_file.labels_of(args_of(), urgent)).toStrictEqual(['enhancement', CRITICAL])
	})

	it('keeps a typed priority label rather than adding the declared one', () => {
		const typed = ['priority:high']

		expect(issue_file.labels_of(args_of({ labels: typed }), urgent)).toStrictEqual([
			...typed,
			'enhancement',
		])
	})
})

describe('issue_file.triage_problem — the run label an auto-ok filing owes', () => {
	it('refuses auto-ok with neither run:lane nor run:solo', () => {
		expect(issue_file.triage_problem(['auto-ok'])).toContain('--label run:lane')
	})

	it.each([['run:lane'], ['run:solo'], ['Run:Lane']])('accepts auto-ok with %s', (label) => {
		expect(issue_file.triage_problem(['auto-ok', label])).toBeUndefined()
	})

	it('leaves a filing without auto-ok as it was', () => {
		expect(issue_file.triage_problem(['bug'])).toBeUndefined()
	})
})

describe('issue_file.origin_problem — the backlink a cross-repository filing owes', () => {
	it('asks nothing of a filing into this repository', () => {
		expect(issue_file.origin_problem('', HERE, HERE)).toBeUndefined()
	})

	it('compares repositories case-insensitively', () => {
		expect(issue_file.origin_problem('', 'JoshuaFolkken/Kit', HERE)).toBeUndefined()
	})

	it.each([
		['a qualified reference', `## Origin\n\n${THERE}#230\n`],
		['an issue URL', `## Origin\n\nhttps://github.com/${THERE}/issues/230\n`],
		['a reference with prose attached', `## Origin\n\n起票元は ${THERE}#230。\n`],
		['a parenthesized reference', `## Origin\n\n- found in (${THERE}#230)\n`],
	])('accepts %s under the heading', (_label, body) => {
		expect(issue_file.origin_problem(body, HERE, THERE)).toBeUndefined()
	})

	it.each([
		['no section', '## 背景\n'],
		['a bare number', '## Origin\n\n#230\n'],
		['a reference outside the section', `## 背景\n\n${THERE}#230\n\n## Origin\n\nnone\n`],
	])(REFUSES, (_label, body) => {
		expect(issue_file.origin_problem(body, HERE, THERE)).toContain('## Origin')
	})
})

describe('issue_file.unacknowledged — the candidates still holding the filing', () => {
	it('holds every candidate not declared separate', () => {
		expect(issue_file.unacknowledged([DUPLICATE_A, DUPLICATE_B], [DUPLICATE_A])).toStrictEqual([
			DUPLICATE_B,
		])
	})

	it('holds nothing once every candidate is declared separate', () => {
		expect(issue_file.unacknowledged([DUPLICATE_A], [DUPLICATE_A])).toStrictEqual([])
	})
})

describe('issue_file.acknowledged — the candidates a filing has answered', () => {
	it('answers only the --distinct numbers when no origin is named', () => {
		expect(
			issue_file.acknowledged({ distinct: [DUPLICATE_A], found_during: undefined }, HERE, HERE),
		).toStrictEqual([DUPLICATE_A])
	})

	it('answers the --found-during origin too, which is never its own duplicate', () => {
		expect(issue_file.acknowledged(WITH_ORIGIN, HERE, HERE)).toStrictEqual([
			DUPLICATE_A,
			DUPLICATE_B,
		])
	})

	it('leaves the same number in another repository to the scout, an unrelated Issue there', () => {
		expect(issue_file.acknowledged(WITH_ORIGIN, THERE, HERE)).toStrictEqual([DUPLICATE_A])
	})
})
