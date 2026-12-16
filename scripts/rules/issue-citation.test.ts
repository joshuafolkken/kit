import { describe, expect, it } from 'vitest'
import { issue_citation } from './issue-citation'

// Reused across the suites below so the same literal is not spelled twice: a cross-repo mention, the
// reference read off it, and a reply mixing a linked reference with a bare one.
const CROSS_REPO_PROSE = 'see joshuafolkken/kit#45'
const CROSS_REPO_REF = 'joshuafolkken/kit#45'
const LINKED_BESIDE_BARE = 'done [#12](https://x) but also #34'
const LINKED_CITATION = '[#12](https://github.com/o/r/issues/12) — 要約'
const INLINE_CODE_MENTION = 'the example `closes #34` is fine'
const PR_MENTION = 'landed in PR #78'

describe('issue_citation — matching fence boundaries', () => {
	it.each([
		'~~~~\n```\n#12\n```\n~~~~',
		'````\n```\n#12\n```\n````',
		'~~~\n~~~ not a closing fence\n#12\n~~~',
	])('excludes nested or incomplete closing delimiters: %s', (fenced) => {
		const message = `${fenced}\n#34`

		expect(issue_citation.prose_lines(message)).toEqual(['#34'])
		expect(issue_citation.bare_references(message)).toEqual(['#34'])
		expect(issue_citation.linkify(message, 'o/r')).toBe(
			`${fenced}\n[#34](https://github.com/o/r/issues/34)`,
		)
	})
})

describe('issue_citation.has_bare_reference', () => {
	it('flags a bare #N in session-facing prose', () => {
		expect(issue_citation.has_bare_reference('closed by #123 earlier')).toBe(true)
	})

	it('flags a bare owner/repo#N', () => {
		expect(issue_citation.has_bare_reference(CROSS_REPO_PROSE)).toBe(true)
	})

	it('is silent on a link-form citation', () => {
		expect(issue_citation.has_bare_reference(LINKED_CITATION)).toBe(false)
	})

	it('is silent on a cross-repo link-form citation', () => {
		expect(issue_citation.has_bare_reference('[joshuafolkken/kit#45](https://github.com/x)')).toBe(
			false,
		)
	})

	it('flags a bare reference sitting beside a linked one', () => {
		expect(issue_citation.has_bare_reference(LINKED_BESIDE_BARE)).toBe(true)
	})

	it('is silent when there is no reference', () => {
		expect(issue_citation.has_bare_reference('no issue here, just prose')).toBe(false)
	})
})

describe('issue_citation.bare_references', () => {
	it('collects the bare references in order', () => {
		expect(issue_citation.bare_references('done in #123 and #456')).toEqual(['#123', '#456'])
	})

	it('keeps the owner/repo prefix on a qualified reference', () => {
		expect(issue_citation.bare_references(CROSS_REPO_PROSE)).toEqual([CROSS_REPO_REF])
	})

	it('drops a reference repeated in the reply', () => {
		expect(issue_citation.bare_references('#7 then #7 again')).toEqual(['#7'])
	})

	it('omits a linked reference sitting beside a bare one', () => {
		expect(issue_citation.bare_references(LINKED_BESIDE_BARE)).toEqual(['#34'])
	})

	it('reads a #N glued to a path-like run, not a single owner/repo, as a fragment, not a citation', () => {
		expect(issue_citation.bare_references('touched src/lib/x#5')).toEqual([])
	})
})

describe('issue_citation.bare_references — tightened detection', () => {
	it('ignores a #N inside a fenced code block', () => {
		const message = 'run this:\n```\ngh api ... closes #12\n```\ndone'

		expect(issue_citation.bare_references(message)).toEqual([])
	})

	it('ignores a #N inside a tilde-fenced code block', () => {
		const message = 'run this:\n~~~\ngh api ... closes #12\n~~~\ndone'

		expect(issue_citation.bare_references(message)).toEqual([])
	})

	it('ignores a #N inside an inline-code span', () => {
		expect(issue_citation.bare_references(INLINE_CODE_MENTION)).toEqual([])
	})

	it('ignores a #N on a quote line', () => {
		expect(issue_citation.bare_references('quoting the body:\n> fixes #56 later')).toEqual([])
	})

	it('ignores a #N read as a PR reference', () => {
		expect(issue_citation.bare_references(PR_MENTION)).toEqual([])
		expect(issue_citation.bare_references('see pull request #90')).toEqual([])
	})

	it('still flags a bare #N outside the fence, code, quote and PR cases', () => {
		const message = '```\ncode #1\n```\ntracked by #99'

		expect(issue_citation.bare_references(message)).toEqual(['#99'])
	})

	it('does not read a word merely ending in "pr" as a PR reference', () => {
		expect(issue_citation.bare_references('the expr #5 broke')).toEqual(['#5'])
	})
})

// joshuafolkken/kit#2995: a `#` and digits that are not an Issue number do not block the stop.
describe('issue_citation.bare_references — non-Issue #digits', () => {
	it.each([
		['a hex color', 'the accent is #1e90ff now'],
		['a heading anchor', 'jump to #12-setup for details'],
		['a heading anchor as a link target', 'see [the setup step](#12) below'],
		['a file fragment', 'read README.md#12 first'],
		['an HTML numeric entity', 'the quote is encoded as &#39; there'],
		['a URL fragment', 'open http://localhost:5173/#12 in the browser'],
	])('ignores %s', (_label, message) => {
		expect(issue_citation.bare_references(message)).toEqual([])
	})

	it('still flags a #N led by a plain word, such as a repository without its owner', () => {
		expect(issue_citation.bare_references('fixed in kit#12 and fixes#34')).toEqual(['#12', '#34'])
	})

	it('still flags the numbers of a range rather than reading the hyphen as an anchor', () => {
		expect(issue_citation.bare_references('see #12-#15 and #3-5')).toEqual(['#12', '#15', '#3'])
	})

	it('still flags a #N closing a sentence or inside parentheses', () => {
		expect(issue_citation.bare_references('fixed in #12. Also (#34), #56')).toEqual([
			'#12',
			'#34',
			'#56',
		])
	})

	it('still flags a qualified owner/repo#N glued to its repository', () => {
		expect(issue_citation.bare_references(CROSS_REPO_PROSE)).toEqual([CROSS_REPO_REF])
	})

	it('leaves the non-Issue #digits untouched through linkify', () => {
		const message = 'color #1e90ff, anchor [setup](#12), entity &#39;'

		expect(issue_citation.linkify(message, 'o/r')).toBe(message)
	})
})

describe('issue_citation.bare_references — leads that are not glued', () => {
	it('still flags a #N led by non-ASCII prose or emphasis rather than reading it as glued', () => {
		expect(issue_citation.bare_references('対応#12 と **#34** と 「#56」')).toEqual([
			'#12',
			'#34',
			'#56',
		])
	})
})

const SLUG = 'joshuafolkken/kit'

// The number-link `linkify` should produce for one same-repo reference, built the way the code does
// so a test names a number rather than restating the URL shape each time.
function link(number: number): string {
	return `[#${String(number)}](https://github.com/${SLUG}/issues/${String(number)})`
}

describe('issue_citation.linkify — rewrites bare references', () => {
	it('rewrites a bare #N to a number-link against the slug', () => {
		expect(issue_citation.linkify('Related: #2328', SLUG)).toBe(`Related: ${link(2328)}`)
	})

	it('rewrites several bare references on one line, left to right', () => {
		expect(issue_citation.linkify('#12 and #34', SLUG)).toBe(`${link(12)} and ${link(34)}`)
	})

	it('links a qualified owner/repo#N against its own repository', () => {
		expect(issue_citation.linkify('see other/repo#9', SLUG)).toBe(
			'see [other/repo#9](https://github.com/other/repo/issues/9)',
		)
	})

	it('rewrites the bare reference outside a fenced block, leaving the fenced one', () => {
		const message = 'run:\n```\ngh api ... closes #12\n```\ntracked by #99'

		expect(issue_citation.linkify(message, SLUG)).toBe(
			`run:\n\`\`\`\ngh api ... closes #12\n\`\`\`\ntracked by ${link(99)}`,
		)
	})
})

// The mentions the scan excludes, shared by the `linkify` and `link_spans` suites.
const EXCLUDED_MENTIONS: ReadonlyArray<[string, string]> = [
	['an already-linked reference', LINKED_CITATION],
	['an inline-code span', INLINE_CODE_MENTION],
	['a quote line', '> fixes #56 later'],
	['a PR reference', PR_MENTION],
	['no reference at all', 'nothing to cite here'],
]

describe('issue_citation.linkify — leaves excluded and unreferenced text untouched', () => {
	it.each(EXCLUDED_MENTIONS)('leaves %s unchanged', (_name, message) => {
		expect(issue_citation.linkify(message, SLUG)).toBe(message)
	})

	// The guarantee the printing side exists for: whatever a command's output was, the detector reads
	// the linkified form as carrying no bare reference.
	it('produces output the bare-reference detector never flags', () => {
		const message = 'Related: #2328, #2330\n> quoting #1\nsee other/repo#9 and `#5`'

		expect(issue_citation.has_bare_reference(issue_citation.linkify(message, SLUG))).toBe(false)
	})
})

// The URL a same-repo span should carry, named by its number.
function issue_link_url(number: number): string {
	return `https://github.com/${SLUG}/issues/${String(number)}`
}

describe('issue_citation.link_spans — positions in the whole message', () => {
	it('places each bare #N by its message index, across lines', () => {
		const message = 'Related: #12\nand #345'

		expect(issue_citation.link_spans(message, SLUG)).toEqual([
			{ start: 9, end: 12, url: issue_link_url(12) },
			{ start: 17, end: 21, url: issue_link_url(345) },
		])
	})

	it('spans a qualified owner/repo#N from its prefix and links its own repository', () => {
		expect(issue_citation.link_spans(CROSS_REPO_PROSE, 'o/r')).toEqual([
			{ start: 4, end: 24, url: 'https://github.com/joshuafolkken/kit/issues/45' },
		])
	})

	// An emoji is two UTF-16 code units, the unit Telegram counts entity offsets in.
	it('counts an emoji before the number as two code units', () => {
		const message = '✅ kit: done\n📱 see #7'
		const spans = issue_citation.link_spans(message, SLUG)

		expect(spans).toEqual([{ start: 19, end: 21, url: issue_link_url(7) }])
		expect(spans.map((span) => message.slice(span.start, span.end))).toEqual(['#7'])
	})

	it.each([...EXCLUDED_MENTIONS, ['a fenced block', '```\ncloses #12\n```']])(
		'yields no span for %s',
		(_name, message) => {
			expect(issue_citation.link_spans(message, SLUG)).toEqual([])
		},
	)
})

describe('issue_citation.is_owner_repo', () => {
	it.each([
		['owner/repo', true],
		['kit', false],
		['a/b/c', false],
		['', false],
	])('reads %j as %s', (slug, expected) => {
		expect(issue_citation.is_owner_repo(slug)).toBe(expected)
	})
})
