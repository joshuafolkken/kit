// joshuafolkken/kit#9182: a link clicked on a served board opens in the browser that clicked it, never
// on the server's machine. A click's URL (`run-board-mouse.ts`) is checked here on both sides — only an
// `http:` or `https:` address is ever opened — and the page opens it in a new tab. Where the browser
// refuses a tab the page did not open inside the click itself (a popup blocker; Safari, once the click
// has gone to the server and back), the page shows the address as a link of its own for the person's
// next click to follow, which no browser refuses.

// The control message that names a URL to the page of a board drawn on the server.
const OPEN_KIND = 'open'
const WEB_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:'])

// Whether `url` is an address a browser opens as a web page.
function is_web_url(url: string): boolean {
	return URL.canParse(url) && WEB_PROTOCOLS.has(new URL(url).protocol)
}

const LINK_STYLE = `
#link {
	position: fixed; top: 0; left: 0; right: 0; z-index: 13; padding: 10px 12px; text-align: center;
	background: rgba(0, 0, 0, .92); border-bottom: 1px solid rgba(255, 255, 255, .65);
	font: 14px system-ui, -apple-system, "Segoe UI", sans-serif;
}
#link a { color: #9cf; overflow-wrap: anywhere; }
#link[hidden] { display: none; }
`

const LINK_HTML = `<div id="link" hidden><a id="link-anchor" target="_blank" rel="noopener noreferrer"></a></div>`

// `board_links.open(url)` opens a web address in a new tab, or offers it as a link where the browser
// refuses the tab.
const LINK_SCRIPT = `
const board_links = (() => {
	const OFFER_MS = 10000
	const bar = document.getElementById('link')
	const anchor = document.getElementById('link-anchor')
	let hiding

	function is_web_url(url) {
		try {
			return ['http:', 'https:'].includes(new URL(url).protocol)
		} catch {
			return false
		}
	}

	function hide() {
		clearTimeout(hiding)
		bar.hidden = true
	}

	// The address as a link the person's own click follows, gone after that click or a while.
	function offer(url) {
		anchor.href = url
		anchor.textContent = 'Open ' + url + ' ↗'
		bar.hidden = false
		clearTimeout(hiding)
		hiding = setTimeout(hide, OFFER_MS)
	}

	function open(url) {
		if (typeof url !== 'string' || !is_web_url(url)) return
		const tab = window.open(url, '_blank')

		if (tab === null || tab === undefined) offer(url)
		else tab.opener = null
	}

	anchor.addEventListener('click', () => setTimeout(hide, 0))

	return { open, is_web_url }
})()
`

const run_board_serve_link = { LINK_HTML, LINK_SCRIPT, LINK_STYLE, OPEN_KIND, is_web_url }

export { run_board_serve_link }
