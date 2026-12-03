import { IncomingMessage } from 'node:http'
import { Socket } from 'node:net'
import { beforeAll, describe, expect, it } from 'vitest'
import { run_board_serve } from './run-board-serve'
import { run_board_serve_host } from './run-board-serve-host'
import { run_board_serve_xterm } from './run-board-serve-xterm'

// joshuafolkken/kit#9182: a page from another site must not read a served board's rounds — its socket
// is taken only from the server's own origin, or from a client that names none (no browser).

const { is_own_origin, request_reply, socket_refusal } = run_board_serve
const HOST = '127.0.0.1:7373'
const OTHER_SITE = 'https://example.com'
const TEXT = 'text/plain; charset=utf-8'

describe('run_board_serve.is_own_origin', () => {
	it('takes the page the server itself served', () => {
		expect(is_own_origin(`http://${HOST}`, HOST)).toBe(true)
	})

	it('takes a client that names no origin, as no browser does', () => {
		expect(is_own_origin(undefined, HOST)).toBe(true)
	})

	it.each([
		['another site', OTHER_SITE],
		['another port of this machine', 'http://127.0.0.1:8080'],
		['an origin that is no address', 'null'],
	])('refuses %s', (_name, origin) => {
		expect(is_own_origin(origin, HOST)).toBe(false)
	})

	it('refuses every origin where the request names no host', () => {
		expect(is_own_origin(`http://${HOST}`, undefined)).toBe(false)
	})
})

// joshuafolkken/kit#9232: a page whose name an attacker points at this machine sends `Origin` and `Host`
// both naming its own site, which agree — the `Host` check refuses it on the page and the socket alike.
const REBIND = 'rebind.attacker:8080'
const ALLOWED = run_board_serve_host.allowed_of({ port: 7373, host: '127.0.0.1', allow_hosts: [] })

function request_to(host: string, url = '/nothing-here'): IncomingMessage {
	const request = new IncomingMessage(new Socket())

	request.headers = { host }
	request.url = url

	return request
}

describe('run_board_serve — a rebinding page', () => {
	it('is answered 403 with the refusal in plain text, before any path is read', async () => {
		const reply = await request_reply(request_to(REBIND), ALLOWED)

		expect(reply).toMatchObject({ status: 403, type: TEXT })
		expect(String(reply.body)).toContain(`--allow-host rebind.attacker`)
	})

	it('has its socket refused though its Origin matches its Host', () => {
		const refusal = socket_refusal({ origin: `http://${REBIND}`, req: request_to(REBIND) }, ALLOWED)

		expect(refusal).toContain('Host "rebind.attacker:8080" is not served')
	})

	it('leaves this machine’s own page and socket served', async () => {
		const reply = await request_reply(request_to(HOST), ALLOWED)

		expect(reply.status).toBe(404)
		expect(
			socket_refusal({ origin: `http://${HOST}`, req: request_to(HOST) }, ALLOWED),
		).toBeUndefined()
	})

	it('still refuses a socket from another site on an allowed Host', () => {
		const refusal = socket_refusal({ origin: OTHER_SITE, req: request_to(HOST) }, ALLOWED)

		expect(refusal).toMatch(/a page from another site is not served/u)
	})
})

// The board's own width provider replaced xterm.js's Unicode 11 addon: the addon is served no more,
// while the xterm.js files the page loads still are — under their digested names only
// (`run-board-serve-xterm.ts`), read from this install as the server starts.
describe('run_board_serve — the xterm.js assets', () => {
	beforeAll(async () => {
		await run_board_serve.bundled([])
	})

	it.each(['/addon-unicode11.js', '/addon-unknown.js', '/xterm.js', '/addon-fit.js'])(
		'answers %s 404',
		async (asset) => {
			const reply = await request_reply(request_to(HOST, asset), ALLOWED)

			expect(reply).toMatchObject({ status: 404, type: TEXT })
		},
	)

	it.each(['xterm', 'addon-fit'])('serves %s.js under its digested name, kept', async (stem) => {
		const { scripts } = await run_board_serve_xterm.served_of()
		const [asset = ''] = new RegExp(String.raw`/${stem}\.[\da-f]{12}\.js`, 'u').exec(scripts) ?? []
		const reply = await request_reply(request_to(HOST, asset), ALLOWED)

		expect(asset).not.toBe('')
		expect(reply).toMatchObject({
			status: 200,
			type: 'text/javascript; charset=utf-8',
			cache: 'public, max-age=31536000, immutable',
		})
	})
})
