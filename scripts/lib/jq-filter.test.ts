import { describe, expect, it } from 'vitest'
import { jq_filter } from './jq-filter'

// The jq subset behind `josh issue:read --jq`. The cases are the expression shapes measured in the
// `gh issue view --json … --jq` reads `direct-issue-read` refused over thirty days.

const ISSUE = {
	number: 7,
	title: 'Title',
	body: 'Body text',
	labels: [{ name: 'bug' }, { name: 'ready' }],
	comments: [{ body: 'c1' }, { body: 'c2' }, { body: 'c3' }],
}

const TITLE_AND_BODY = 'Title\nBody text'

function printed(expression: string, input: unknown = ISSUE): string {
	const result = jq_filter.run(expression, input)

	return result.kind === 'ok' ? jq_filter.output_text(result.values) : `error: ${result.message}`
}

describe('jq_filter.run — the measured shapes', () => {
	it.each([
		['.body', 'Body text'],
		[String.raw`.title+"\n"+.body`, TITLE_AND_BODY],
		['.comments[].body', 'c1\nc2\nc3'],
		['.title, .body', TITLE_AND_BODY],
		['(.comments[]|.body)', 'c1\nc2\nc3'],
		['[.labels[].name]|join(",")', 'bug,ready'],
		['.comments[-2:]|.[].body', 'c2\nc3'],
		['.comments[0].body', 'c1'],
		[String.raw`"#\(.number) \(.title)"`, '#7 Title'],
		['.comments|length', '3'],
		['[.number, .title]|@tsv', '7\tTitle'],
		['.labels|map(.name)|join(" ")', 'bug ready'],
		['.body|split(" ")|.[0]', 'Body'],
	])('%s', (expression, expected) => {
		expect(printed(expression)).toBe(expected)
	})

	it('builds an object, with bare and quoted keys', () => {
		expect(printed('{t: .title, "n": .number}')).toBe(JSON.stringify({ t: 'Title', n: 7 }))
	})

	it('answers null for a field the object lacks', () => {
		expect(printed('.missing')).toBe('null')
	})

	it('answers null for an inherited key such as .constructor', () => {
		expect(printed('.constructor')).toBe('null')
	})
})

// Checked against jq itself: `jq -nc '{a:(1,2),b:(3,4)}'`.
describe('jq_filter.run — object construction order', () => {
	it('varies the last multi-output entry fastest, as jq does', () => {
		const objects = [
			{ a: 1, b: 3 },
			{ a: 1, b: 4 },
			{ a: 2, b: 3 },
			{ a: 2, b: 4 },
		]

		expect(printed('{a: (1, 2), b: (3, 4)}')).toBe(
			objects.map((object) => JSON.stringify(object)).join('\n'),
		)
	})
})

describe('jq_filter.run — errors', () => {
	it('reports a runtime error rather than an empty answer', () => {
		expect(printed('.body[]')).toBe('error: Cannot iterate over string')
	})

	it.each(['select(.n == 1)', '.title // "x"', 'if . then 1 else 2 end', '$x', '..', '.a?'])(
		'reports %s as outside the subset',
		(expression) => {
			expect(printed(expression)).toBe(`error: unsupported jq expression: ${expression}`)
		},
	)

	it.each(['.a )', '.a['])('refuses %s: trailing tokens or an unclosed bracket', (expression) => {
		expect(printed(expression)).toBe(`error: unsupported jq expression: ${expression}`)
	})
})

describe('jq_filter.output_text', () => {
	it('prints a string raw and any other value as compact JSON, one per line', () => {
		expect(jq_filter.output_text(['a\nb', 1, { k: [true] }])).toBe('a\nb\n1\n{"k":[true]}')
	})

	it('prints nothing for no outputs', () => {
		expect(jq_filter.output_text([])).toBe('')
	})
})
