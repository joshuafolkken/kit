import { read_repo_file } from '#scripts/document/ai-document-fixture'
import { document_section } from '#scripts/document/document-section'
import { USAGE_ERROR_EXIT_CODE } from '#scripts/josh/josh-composite-arguments'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { producer_brief } from './producer-brief'

// 2026-11-28: the main line wrote "run the tests now" into its own producer brief. The standing part
// now comes from this command, and only the person's quoted words lift the deferral.

const NAME = 'theme'
const QUOTE_FLAG = '--tests-now-quote'
const BARE_FLAG = '--tests-now'
const FINISH_FLAG = '--finish-quote'
const RETIRED_CARRY_FLAG = '--carry'
const MAIN_LINE_WISH = 'the main line’s own wish'
const USER_WORDS = 'テストと gate も'
const DEFERRED_LINE = 'they wait for the finish'
const FINISH_ITEM_LINE = 'report it as a finish item; do not fix it now'

function printed(): string {
	return vi.mocked(console.info).mock.calls.flat().join('\n')
}

// A row: what the quote is, and the quote.
type Refused = readonly [string, string]

// Each quote passed with `flag` refused with `refusal`, and no brief printed.
function refuses_each(flag: string, refusal: string, rows: ReadonlyArray<Refused>): void {
	it.each(rows)('refuses %s and prints no brief', (_name, quote) => {
		expect(producer_brief.run([NAME, flag, quote])).toBe(1)
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining(refusal))
		expect(console.info).not.toHaveBeenCalled()
	})
}

beforeEach(() => {
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('producer_brief.run — the default brief', () => {
	it.each([
		'Producer brief — standing part. Append the goal and the investigation conclusion.',
		'branch: wip/theme',
		'Dispatched with `isolation: "worktree"`: a producer in the main checkout returns without working',
		'Build on this branch only; merge another in only when the main line names it',
		'`pnpm josh git:checkpoint theme "<what>"`',
		'`.claude/agents/producer.md`',
		'`pnpm josh git:remove <path>`',
		DEFERRED_LINE,
		'Do not run the tests, the scoped checks (`lint:related`, `test:related`, `check:related`)',
		FINISH_ITEM_LINE,
		'Never push, merge into `main` or open a pull request',
		'stop that step and report its exact text',
	])('prints the standing part: %s', (phrase) => {
		expect(producer_brief.run([NAME])).toBe(0)
		expect(printed()).toContain(phrase)
	})
})

describe('producer_brief.run — the user asked for the tests now', () => {
	it('replaces the deferral with the quoted request', () => {
		expect(producer_brief.run([NAME, QUOTE_FLAG, USER_WORDS])).toBe(0)
		expect(printed()).toContain(`The user asked for the tests and the gate now: "${USER_WORDS}"`)
		expect(printed()).toContain('the pre-commit review still waits for the finish')
		expect(printed()).not.toContain(DEFERRED_LINE)
		expect(printed()).not.toContain(FINISH_ITEM_LINE)
	})

	refuses_each(QUOTE_FLAG, 'is not a request', [
		[MAIN_LINE_WISH, 'run tests, lint and the type check now'],
		['a deferral', 'テストと gate も後回しで'],
		['a quoted request', '「テストと gate も」'],
		['a blank quote', ' '],
	])
})

// 2026-11-30: the user's policy — the finish is done in the session, so the run only lands the branch.
// A negation that does not govern the finish word leaves the call standing.
const FINISH_CALLS: ReadonlyArray<string> = [
	'仕上げ',
	'仕上げてコミットして',
	'fullrun new',
	'仕上げを進めて コミット前レビューまでやって欲しい',
	'finish it and commit',
	"don't wait, commit it",
	'no questions, finish it',
	'No, commit.',
	'コミットしてレビューなしで',
	'仕上げて',
	'仕上げを進めて',
	'コミットして',
	'仕上げなさい',
	'仕上げなきゃ',
	'コミットしないと',
	'仕上げないとね、進めて',
	'コミットしなくちゃ',
	'コミットしなくては',
	'コミットしなよ',
	'仕上げな',
	'コミットずつ進めて',
]

// The person's words negating the finish word itself.
const NEGATED_CALLS: ReadonlyArray<string> = [
	'コミットはまだしないで',
	'仕上げは不要',
	"don't commit yet",
	'まだ仕上げないで',
	'仕上げずに置いておいて',
	'仕上げなくていい',
	'仕上げない',
	'仕上げないで',
	'仕上げずに',
	'コミットしない',
	'コミットはしないで',
	'コミットするな',
	'コミットしなくていい',
	'コミットはまだ',
	'仕上げは待って',
	'仕上げるな',
	'まだ仕上げるな',
	'仕上げるのはやめて',
	'仕上げるのは待って',
	'仕上げるのはまだ',
	'コミットするのはやめて',
	'コミットしちゃだめ',
	'仕上げは見送り',
	'hold off on the commit',
	'wait to finish',
]

describe('producer_brief.run — the user called for the finish', () => {
	it.each(FINISH_CALLS)('prints the finish for "%s"', (words) => {
		expect(producer_brief.run([NAME, FINISH_FLAG, words])).toBe(0)
		expect(printed()).toContain(`This is the finish — the user: "${words}"`)
		expect(printed()).not.toContain(DEFERRED_LINE)
		expect(printed()).not.toContain(FINISH_ITEM_LINE)
	})

	refuses_each(FINISH_FLAG, 'call for the finish', [
		[MAIN_LINE_WISH, 'run everything now'],
		['a quoted call', '「仕上げ」'],
		...NEGATED_CALLS.map((words): Refused => [`the negated call "${words}"`, words]),
	])

	it('prints the usage for both flags at once', () => {
		expect(producer_brief.run([NAME, FINISH_FLAG, '仕上げ', QUOTE_FLAG, USER_WORDS])).toBe(
			USAGE_ERROR_EXIT_CODE,
		)
	})
})

// 2026-12-02 (#9296): a depth measured before the finish missed the tests it added and handed a large
// branch over unverified; every finish now carries its verdict.
describe('producer_brief.run — the depth of the finish', () => {
	const CALL = '仕上げて'

	it('carries the verdict with the finish quote alone', () => {
		expect(producer_brief.run([NAME, FINISH_FLAG, CALL])).toBe(0)
		expect(printed()).toContain('Run the finish (carry) as `.claude/agents/producer.md` states')
		expect(printed()).toContain('`pnpm josh wip:verdict --record <name> --rounds <1|2|3|4|5>`')
	})

	it.each([
		['the retired --carry after the finish quote', [NAME, FINISH_FLAG, CALL, RETIRED_CARRY_FLAG]],
		['--carry after the tests-now quote', [NAME, QUOTE_FLAG, USER_WORDS, RETIRED_CARRY_FLAG]],
		['another word after the finish quote', [NAME, FINISH_FLAG, CALL, 'more']],
	])('refuses with the usage %s', (_name, argv) => {
		expect(producer_brief.run(argv)).toBe(USAGE_ERROR_EXIT_CODE)
		expect(console.error).toHaveBeenCalledWith(expect.not.stringContaining(RETIRED_CARRY_FLAG))
		expect(console.info).not.toHaveBeenCalled()
	})
})

// 2026-12-15: the stamps are kept per worktree, so the finish steps come back to this producer.
describe('producer_brief.run — the finish review findings', () => {
	it('sends them back to the finishing producer', () => {
		expect(producer_brief.run([NAME, FINISH_FLAG, '仕上げて'])).toBe(0)
		expect(printed()).toContain('the main line sends you each later finish step by SendMessage')
		expect(printed()).not.toContain('fresh producer')
	})
})

// 2026-12-05 (F28): the main line hand-wrote the ownership paragraph for parallel producers.
const OWNS_FLAG = '--owns'
const OTHERS_FLAG = '--others'
const OWNS = 'scripts/hooks/a.ts'
const OTHERS = 'prompts/b.md'
const OWNERSHIP = [OWNS_FLAG, OWNS, OTHERS_FLAG, OTHERS]
// The standing part without the ownership lines: six lines and the deferral line.
const PLAIN_LINE_COUNT = 7
const OWNERSHIP_LINES: ReadonlyArray<string> = [
	`Files you own: ${OWNS}. Files the others own: ${OTHERS}.`,
	'Other producers work wip/theme at once (`prompts/collaboration-workflow/no-filing.md` → "handoff")',
	'When wip/theme moves, `pnpm josh git:checkpoint theme "<what>"` takes it in; never run `git merge` yourself.',
	'Before touching a shared file nobody owns, stop and report it.',
	'The machine is shared: run only the checks you need.',
]

describe('producer_brief.run — several producers on the branch', () => {
	it.each(OWNERSHIP_LINES)('prints the ownership lines: %s', (phrase) => {
		expect(producer_brief.run([NAME, ...OWNERSHIP])).toBe(0)
		expect(printed()).toContain(phrase)
		expect(printed()).toContain(DEFERRED_LINE)
	})

	it('prints them with the others in either order and with a quote', () => {
		expect(
			producer_brief.run([NAME, OTHERS_FLAG, OTHERS, FINISH_FLAG, '仕上げ', OWNS_FLAG, OWNS]),
		).toBe(0)
		expect(printed()).toContain(`Files you own: ${OWNS}.`)
		expect(printed()).toContain('This is the finish')
	})

	it('leaves the brief without them unchanged', () => {
		expect(producer_brief.run([NAME])).toBe(0)
		const plain = printed()

		expect(plain).not.toContain('Files you own')
		expect(plain).not.toContain('nobody owns')
		expect(plain.split('\n')).toHaveLength(PLAIN_LINE_COUNT)
	})

	it('names the ownership flags in the usage', () => {
		expect(producer_brief.run([NAME, OWNS_FLAG, OWNS])).toBe(USAGE_ERROR_EXIT_CODE)
		expect(console.error).toHaveBeenCalledWith(
			expect.stringContaining('[--owns "<files>" --others "<files>"]'),
		)
	})
})

const REQUEST_FLAG = '--request-quote'
const REQUEST_ONE = '同じものを2回送らず'
const REQUEST_TWO = '仕上げが遅い'

// The user's request words reach the producer numbered, each a criterion the deliverable is held to.
describe('producer_brief.run — the request quotes', () => {
	it('numbers each quote Q1, Q2, … in the order given', () => {
		expect(producer_brief.run([NAME, REQUEST_FLAG, REQUEST_ONE, REQUEST_FLAG, REQUEST_TWO])).toBe(0)
		expect(printed()).toContain(`  - Q1「${REQUEST_ONE}」\n  - Q2「${REQUEST_TWO}」`)
	})

	it('holds the deliverable, the report and the acceptance criteria to each Qn', () => {
		expect(producer_brief.run([NAME, REQUEST_FLAG, REQUEST_ONE, ...OWNERSHIP])).toBe(0)
		expect(printed()).toContain('the deliverable must satisfy each Qn')
		expect(printed()).toContain("the hand-off brief's acceptance criteria name each Qn")
		expect(printed()).toContain(`Files you own: ${OWNS}.`)
	})

	it('prints no request line without a quote', () => {
		expect(producer_brief.run([NAME])).toBe(0)
		expect(printed()).not.toContain('Q1')
	})

	it('refuses a blank quote with the usage', () => {
		expect(producer_brief.run([NAME, REQUEST_FLAG, ' '])).toBe(USAGE_ERROR_EXIT_CODE)
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining(REQUEST_FLAG))
	})
})

// The brief points at the rules instead of copying them: a renamed heading would leave a dead pointer.
const NO_FILING_POINTER = /`prompts\/collaboration-workflow\/no-filing\.md` → "([^"]+)"/gu

describe('producer_brief.run — the pointers', () => {
	it('names no-filing.md sections that resolve', () => {
		expect(producer_brief.run([NAME, ...OWNERSHIP])).toBe(0)
		const titles = [...printed().matchAll(NO_FILING_POINTER)].map(([, title = '']) => title)
		const markdown = read_repo_file('prompts/collaboration-workflow/no-filing.md')

		expect(titles).toEqual(['work-branches', 'handoff', 'finish'])
		for (const title of titles) expect(document_section.section(markdown, title)).toBeDefined()
	})
})

describe('producer_brief.run — usage', () => {
	it.each([
		['--owns alone', [NAME, OWNS_FLAG, OWNS]],
		['--others alone', [NAME, OTHERS_FLAG, OTHERS]],
		['a blank --owns', [NAME, OWNS_FLAG, ' ', OTHERS_FLAG, OTHERS]],
		['--owns twice', [NAME, ...OWNERSHIP, OWNS_FLAG, OWNS]],
		['--owns without its value', [NAME, OTHERS_FLAG, OTHERS, OWNS_FLAG]],
		['no name', []],
		['a name with a slash', ['a/b']],
		['the flag without its value', [NAME, QUOTE_FLAG]],
		['a bare flag', [NAME, BARE_FLAG]],
		['an unknown flag with a value', [NAME, BARE_FLAG, USER_WORDS]],
		['an extra argument', [NAME, QUOTE_FLAG, USER_WORDS, 'more']],
	])('prints the usage for %s', (_name, argv) => {
		expect(producer_brief.run(argv)).toBe(USAGE_ERROR_EXIT_CODE)
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining('usage:'))
		expect(console.info).not.toHaveBeenCalled()
	})
})
