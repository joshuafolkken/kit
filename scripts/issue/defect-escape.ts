import { issue_body_keys } from './issue-body-keys'
import { markdown_section } from './markdown-section'

// The class of a bug body's escape-reason line (the `escape_reason` key in either language): why the
// checks let the defect through, so `defect:report` can show which check to strengthen. The free text
// is sorted by keyword, the first class whose pattern matches winning, so the same line always lands
// in the same class.

type EscapeClass =
	| 'unknown'
	| 'ci-only'
	| 'mocked boundary'
	| 'out of a scoped check'
	| 'review missed'
	| 'no test or check for the path'
	| 'other'
	| 'no escape line'

interface EscapeRule {
	name: EscapeClass
	pattern: RegExp
}

const NO_LINE: EscapeClass = 'no escape line'
const OTHER: EscapeClass = 'other'

// Most specific first: a reason that names a mock also says a test missed it, so "no test" comes late.
const RULES: ReadonlyArray<EscapeRule> = [
	{ name: 'unknown', pattern: /^(?:不明|unknown|.*未記載)/iu },
	{ name: 'ci-only', pattern: /必須の検査では|required check|CI でしか|only (?:in|on) CI/iu },
	{ name: 'mocked boundary', pattern: /モック|スタブ|mock|stub|fake/iu },
	{
		name: 'out of a scoped check',
		pattern:
			/(?:test|lint|check):related|関連テスト|対象外|scoped|skipped|only its changed files|走らな|回らな/iu,
	},
	{ name: 'review missed', pattern: /レビューで|見落と|review(?:er)? missed/iu },
	{
		name: 'no test or check for the path',
		pattern: /テスト|検査|確かめ|見ていない|仕組みが無|test|check|cover/iu,
	},
]

// Every escape class in print order, each reason class before the two that name no reason.
const CLASSES: ReadonlyArray<EscapeClass> = [...RULES.map((rule) => rule.name), OTHER, NO_LINE]

// The text after the first escape-reason line's key, in either body language; `undefined` without one.
function reason(body: string): string | undefined {
	const prefixes = issue_body_keys.prefix_variants('escape_reason')

	for (const line of markdown_section.unfenced_lines(body)) {
		const trimmed = line.trim()
		const prefix = prefixes.find((candidate) => trimmed.startsWith(candidate))

		if (prefix !== undefined) return trimmed.slice(prefix.length).trim()
	}

	return undefined
}

function classify(text: string | undefined): EscapeClass {
	if (text === undefined || text === '') return NO_LINE

	return RULES.find((rule) => rule.pattern.test(text))?.name ?? OTHER
}

function class_of(body: string): EscapeClass {
	return classify(reason(body))
}

const defect_escape = { class_of, classify, CLASSES, NO_LINE, reason }

export type { EscapeClass }
export { defect_escape }
