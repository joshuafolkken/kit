import { describe, expect, it } from 'vitest'
import { run_board_serve_dom_fixture, type StubNode } from './run-board-serve-dom-fixture'
import { run_board_serve_link } from './run-board-serve-link'

// joshuafolkken/kit#9182: a link clicked on a served board opens in the browser that clicked it — only
// a web address, in a new tab, and offered as a link of its own where the browser refuses the tab.

const { LINK_HTML, LINK_SCRIPT, is_web_url } = run_board_serve_link
const { by_id, run_over } = run_board_serve_dom_fixture
const WEB = 'https://github.com/joshuafolkken/kit/issues/9182'
const NOT_WEB = ['data:text/html,x', 'file:///etc/passwd', 'not a url']

interface Links {
	open: (url: unknown) => void
	is_web_url: (url: string) => boolean
}

interface Tab {
	opener: unknown
}

interface LinkPage {
	root: StubNode
	links: Links
	opened: Array<string>
}

// The link script over its markup, the window answering each open with `tab` — `undefined` as a
// browser that refuses the tab does.
function page_of(tab: Tab | undefined): LinkPage {
	const opened: Array<string> = []
	const window = {
		open: (url: string) => {
			opened.push(url)

			return tab
		},
	}
	const { root, value } = run_over(LINK_HTML, LINK_SCRIPT, 'board_links', {
		globals: { window, URL },
	})

	return { root, links: value as Links, opened }
}

describe('run_board_serve_link.is_web_url', () => {
	it('takes an http or https address as a web page', () => {
		expect([is_web_url(WEB), is_web_url('http://127.0.0.1:7373/')]).toStrictEqual([true, true])
	})

	it.each(NOT_WEB)('refuses “%s”', (url) => {
		expect(is_web_url(url)).toBe(false)
	})

	it('reads an address as the page’s script does', () => {
		const { links } = page_of(undefined)

		expect([WEB, ...NOT_WEB].map((url) => links.is_web_url(url))).toStrictEqual(
			[WEB, ...NOT_WEB].map((url) => is_web_url(url)),
		)
	})
})

describe('run_board_serve_link — the page opens a link', () => {
	it('opens a web address in a new tab, cut from the page that opened it', () => {
		const tab: Tab = { opener: 'page' }
		const { root, links, opened } = page_of(tab)

		links.open(WEB)

		expect(opened).toStrictEqual([WEB])
		expect(tab.opener).toBeNull()
		expect(by_id(root, 'link')?.hidden).toBe(true)
	})

	it('opens nothing for an address that is no web page', () => {
		const { links, opened } = page_of({ opener: undefined })

		for (const url of [...NOT_WEB, 1]) links.open(url)

		expect(opened).toStrictEqual([])
	})

	it('offers the address as a link where the browser refuses the tab', () => {
		const { root, links } = page_of(undefined)

		links.open(WEB)
		const anchor = by_id(root, 'link-anchor')

		expect(by_id(root, 'link')?.hidden).toBe(false)
		expect(anchor?.textContent).toBe(`Open ${WEB} ↗`)
		expect(anchor).toMatchObject({ href: WEB })
	})
})
