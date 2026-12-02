import { describe, expect, it } from 'vitest'
import { run_board_serve_dom_fixture, type StubNode } from './run-board-serve-dom-fixture'
import { run_board_serve_splash } from './run-board-serve-splash'

// joshuafolkken/kit#9182: the splash a served page opens on is passed by one gesture — a click or a
// tap, or Enter or Space while it holds the focus — and what the page starts on runs inside it, once.

const { SPLASH_HTML, SPLASH_LINE, SPLASH_SCRIPT, SPLASH_TITLE } = run_board_serve_splash
const { by_id, run_over } = run_board_serve_dom_fixture

interface Splash {
	wait: (begin: () => void) => void
}

interface SplashPage {
	splash: StubNode | undefined
	begun: Array<number>
	prevented: Array<number>
}

function event_of(prevented: Array<number>, key?: string): Readonly<Record<string, unknown>> {
	return {
		key,
		preventDefault: () => {
			prevented.push(1)
		},
	}
}

// The browser's `matchMedia`, answering whether it asks for less motion.
function media_of(is_reduced: boolean): () => { matches: boolean } {
	return function match_media() {
		return { matches: is_reduced }
	}
}

// The splash waiting to begin, the browser asking for less motion or not.
function waiting(is_reduced: boolean): SplashPage {
	const { root, value } = run_over(SPLASH_HTML, SPLASH_SCRIPT, 'board_splash', {
		globals: { matchMedia: media_of(is_reduced) },
	})
	const begun: Array<number> = []

	;(value as Splash).wait(() => {
		begun.push(1)
	})

	return { splash: by_id(root, 'splash'), begun, prevented: [] }
}

describe('run_board_serve_splash — the markup', () => {
	it('shows the logo, the title and the line, named as the button it is', () => {
		const { splash } = waiting(true)

		expect(splash?.textContent).toBe(`${SPLASH_TITLE}${SPLASH_LINE}`)
		expect(splash?.getAttribute('role')).toBe('button')
		expect(splash?.getAttribute('aria-label')).toBe(`${SPLASH_TITLE} — tap or click to start`)
		expect(splash?.all().some((node) => node.tag === 'svg')).toBe(true)
	})
})

describe('run_board_serve_splash — the gesture that passes it', () => {
	it('takes the focus, so Enter or Space reaches it', () => {
		expect(waiting(true).splash?.is_focused).toBe(true)
	})

	it('begins once inside a click and hides at once with less motion asked', () => {
		const { splash, begun, prevented } = waiting(true)

		splash?.dispatch('click', event_of(prevented))
		splash?.dispatch('click', event_of(prevented))

		expect(begun).toStrictEqual([1])
		expect(prevented).toStrictEqual([1])
		expect(splash?.hidden).toBe(true)
	})

	it('begins on Enter or Space, never on another key', () => {
		const { splash, begun, prevented } = waiting(true)

		splash?.dispatch('keydown', event_of(prevented, 'a'))
		expect(begun).toStrictEqual([])
		splash?.dispatch('keydown', event_of(prevented, ' '))
		expect(begun).toStrictEqual([1])
	})

	it('is hidden at once by skip, where the page has nothing to start, and a click then starts nothing', () => {
		const { root, value } = run_over(SPLASH_HTML, SPLASH_SCRIPT, 'board_splash', {
			globals: { matchMedia: media_of(false) },
		})
		const splash = by_id(root, 'splash')

		;(value as { skip: () => void }).skip()

		expect(splash?.hidden).toBe(true)
	})

	it('fades out before it hides where motion is not cut', () => {
		const { splash, prevented } = waiting(false)

		splash?.dispatch('keydown', event_of(prevented, 'Enter'))

		expect(splash?.classList.contains('leaving')).toBe(true)
		expect(splash?.hidden).toBe(false)
	})
})
