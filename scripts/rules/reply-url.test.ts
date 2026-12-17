import { describe, expect, it } from 'vitest'
import { reply_url } from './reply-url'
import { stop_rules } from './stop-rules'
import { stop_rules_fixture } from './stop-rules-fixture'

const { prose_context: context } = stop_rules_fixture

const FENCE = '```'
const URL = 'https://github.com/joshuafolkken/kit/issues/1'
const WRAPPED_REPLY = `Filed（${URL}）。`

describe('reply_url.has_run_on_url — a bare URL running into a non-ASCII character', () => {
	it.each([
		['wrapped in full-width brackets', WRAPPED_REPLY],
		['followed by a full-width full stop', `Filed: ${URL}。`],
		['followed by a full-width comma', `${URL}、next`],
		['followed by a closing corner bracket', `「${URL}」`],
	])('flags a URL %s', (_case, message) => {
		expect(reply_url.has_run_on_url(message)).toBe(true)
	})
})

describe('reply_url.has_run_on_url — a URL that ends itself', () => {
	it.each([
		['a markdown link before full-width punctuation', `Filed（[#1](${URL})）。`],
		['a markdown link whose label is the URL itself', `Filed: [${URL}](${URL})。`],
		['a bare URL ended by a half-width space', `Filed: ${URL} 。`],
		['a bare URL at the line end', `Filed:\n${URL}\nnext`],
		['a URL in inline code', `\`${URL}\`。`],
		['an angle-bracket link', `<${URL}>。`],
		['a URL in a fenced block', `${FENCE}\n${URL}。\n${FENCE}`],
		['a URL in a quote line', `> ${URL}。`],
		['a URL before ASCII punctuation', `Filed (${URL}).`],
	])('does not flag %s', (_case, message) => {
		expect(reply_url.has_run_on_url(message)).toBe(false)
	})
})

describe('stop_rules.stop_outcome — reply url', () => {
	it('sends back a reply with a URL wrapped in full-width brackets', () => {
		const { reason } = stop_rules.stop_outcome(context({ message: WRAPPED_REPLY }))

		expect(reason).toContain(reply_url.REASON)
	})

	it('stands down in a headless session, whose reply has no reader', () => {
		const headless = context({ message: WRAPPED_REPLY, headless_agent: true })

		expect(stop_rules.stop_outcome(headless).reason).toBeUndefined()
	})
})
