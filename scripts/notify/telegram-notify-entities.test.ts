import { afterEach, describe, expect, it, vi } from 'vitest'
import {
	build_text,
	message_payload,
	telegram_notify,
	type TelegramSendInput,
} from './telegram-notify'

const CHAT_ID = 'chat-456'
const SLUG = 'joshuafolkken/kit'
const TELEGRAM_TEXT_LIMIT = 4096
const TELEGRAM_ENTITY_LIMIT = 100
const LONG_BODY_REPEAT = 1000
const OVER_ENTITY_LIMIT = 150
const NO_PREVIEW = { is_disabled: true }

function issue_url(number: number): string {
	return `https://github.com/${SLUG}/issues/${String(number)}`
}

function make_input(body: string): TelegramSendInput {
	return {
		task_type: 'warning',
		repo_name: SLUG,
		issue_title: 'Supervisor stopped',
		body,
		issue_url: undefined,
		pr_url: undefined,
	}
}

afterEach(() => {
	vi.unstubAllEnvs()
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

describe('message_payload — text_link entities over bare #N', () => {
	// The header's emoji is two UTF-16 code units, the unit Telegram counts offsets in.
	it('covers each #N by its UTF-16 offset after an emoji header', () => {
		const text = '⚠️ kit: Completed with a warning\nblocked by #12 and #345'
		const payload = message_payload(CHAT_ID, text, SLUG)

		expect(payload).toEqual({
			chat_id: CHAT_ID,
			text,
			link_preview_options: NO_PREVIEW,
			entities: [
				{ type: 'text_link', offset: 44, length: 3, url: issue_url(12) },
				{ type: 'text_link', offset: 52, length: 4, url: issue_url(345) },
			],
		})
	})

	it.each([
		['missing', undefined],
		['not owner/repo-shaped', 'kit'],
	])('sends no entities when the slug is %s', (_name, repo_name) => {
		const payload = message_payload(CHAT_ID, 'see #12', repo_name)

		expect(payload).toEqual({ chat_id: CHAT_ID, text: 'see #12', link_preview_options: NO_PREVIEW })
	})
})

describe('message_payload — entities stay within Telegram’s bounds', () => {
	it('caps the entities at Telegram’s limit', () => {
		const text = Array.from({ length: OVER_ENTITY_LIMIT }, (_, index) => `#${String(index + 1)}`)
		const payload = message_payload(CHAT_ID, text.join(' '), SLUG)

		expect(payload.entities).toHaveLength(TELEGRAM_ENTITY_LIMIT)
	})

	// The entities are read off the cut text, so a reference the cut dropped is not linked and every
	// span stays inside what is sent.
	it('keeps every entity inside a text cut to the length limit', () => {
		const text = build_text(make_input('see #7 '.repeat(LONG_BODY_REPEAT)))
		const entities = message_payload(CHAT_ID, text, SLUG).entities ?? []

		expect(text).toHaveLength(TELEGRAM_TEXT_LIMIT)
		expect(entities.length).toBeGreaterThan(0)

		for (const entity of entities) {
			expect(entity.offset + entity.length).toBeLessThanOrEqual(text.length)
			expect(text.slice(entity.offset, entity.offset + entity.length)).toBe('#7')
		}
	})
})

// The JSON body `send` posts for `input`.
async function posted_body(input: TelegramSendInput): Promise<unknown> {
	vi.stubEnv('TELEGRAM_BOT_TOKEN', 'bot-token-123')
	vi.stubEnv('TELEGRAM_CHAT_ID', CHAT_ID)
	vi.stubEnv('JOSH_NOTIFY', undefined)
	const fetch_spy = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}'))

	vi.stubGlobal('fetch', fetch_spy)
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	await telegram_notify.send(input)

	return JSON.parse(String(fetch_spy.mock.calls[0]?.[1]?.body))
}

describe('telegram_notify.send — the request body carries the entities', () => {
	it('posts the entities and the disabled link preview', async () => {
		expect(await posted_body(make_input('blocked by #12'))).toMatchObject({
			link_preview_options: NO_PREVIEW,
			entities: [{ type: 'text_link', url: issue_url(12) }],
		})
	})

	// `josh notify` and `josh followup` show the short name in the header and carry the slug beside it.
	it('links against repo_slug when the header carries the short name', async () => {
		const body = await posted_body({
			...make_input('blocked by #123'),
			repo_name: 'kit',
			repo_slug: SLUG,
		})

		expect(body).toMatchObject({
			text: expect.stringContaining('kit: '),
			entities: [{ type: 'text_link', url: issue_url(123) }],
		})
	})
})
