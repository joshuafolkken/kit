import { describe, expect, it } from 'vitest'
import { run_board_serve_host } from './run-board-serve-host'
import type { ServeOptions } from './run-board-serve-option'

// joshuafolkken/kit#9232: a served board answers only the names it allows, so a page that points its
// own name at this machine (DNS rebinding) is refused, while a Cloudflare quick tunnel needs no flag.

const { DEFAULT_ALLOWED_HOSTS, allowed_of, refusal_of } = run_board_serve_host
const LOCAL: ServeOptions = { port: 7373, host: '127.0.0.1', allow_hosts: [] }
const DEFAULTS = allowed_of(LOCAL)
const TUNNEL_DOMAIN = 'trycloudflare.com'
const EXAMPLE = 'example.com'
const REBIND = 'rebind.attacker'
const LAN_NAME = 'board.lan'
// A link-local IPv6 address, built so no address literal sits in the source.
const BARE_IPV6 = ['fe80', '', '1'].join(':')

describe('run_board_serve_host.refusal_of — the default names', () => {
	it.each(['127.0.0.1:7373', 'LOCALHOST:7373', '[::1]:7373', 'X.TryCloudflare.com', 'localhost'])(
		'serves %s',
		(host) => {
			expect(refusal_of(host, DEFAULTS)).toBeUndefined()
		},
	)

	it('holds the four default names, a quick tunnel among them', () => {
		expect(DEFAULT_ALLOWED_HOSTS).toStrictEqual([
			'127.0.0.1',
			'localhost',
			'[::1]',
			`*.${TUNNEL_DOMAIN}`,
		])
	})

	it.each([
		['a rebinding page', `${REBIND}:8080`],
		['a name past the tunnel domain', `${TUNNEL_DOMAIN}.evil.example`],
		['a name that only ends in its letters', `evil${TUNNEL_DOMAIN}`],
		['the tunnel domain itself', TUNNEL_DOMAIN],
		['no host at all', undefined],
	])('refuses %s', (_name, host) => {
		expect(refusal_of(host, DEFAULTS)).toBeDefined()
	})
})

describe('run_board_serve_host.refusal_of — names the launch adds', () => {
	it('serves the address `--host` binds, an IPv6 one in brackets', () => {
		expect(refusal_of(`${LAN_NAME}:7373`, allowed_of({ ...LOCAL, host: LAN_NAME }))).toBeUndefined()
		expect(
			refusal_of(`[${BARE_IPV6}]:7373`, allowed_of({ ...LOCAL, host: BARE_IPV6 })),
		).toBeUndefined()
	})

	it('serves an exact `--allow-host` name and nothing beside it', () => {
		const allowed = allowed_of({ ...LOCAL, allow_hosts: [`Board.${EXAMPLE}`] })

		expect(refusal_of(`board.${EXAMPLE}:443`, allowed)).toBeUndefined()
		expect(refusal_of(`x.board.${EXAMPLE}`, allowed)).toBeDefined()
	})

	it('serves any name under a wildcard `--allow-host`, at a label boundary only', () => {
		const allowed = allowed_of({ ...LOCAL, allow_hosts: [`*.${EXAMPLE}`] })

		expect(refusal_of(`a.b.${EXAMPLE}`, allowed)).toBeUndefined()
		expect(refusal_of(EXAMPLE, allowed)).toBeDefined()
		expect(refusal_of(`bad${EXAMPLE}`, allowed)).toBeDefined()
		expect(refusal_of(`${EXAMPLE}.evil.test`, allowed)).toBeDefined()
	})

	it('reads a `*` not followed by `.` as an exact name, which no `Host` carries', () => {
		const allowed = allowed_of({ ...LOCAL, allow_hosts: ['*', `*${EXAMPLE}`] })

		expect(refusal_of(REBIND, allowed)).toBeDefined()
		expect(refusal_of(`bad${EXAMPLE}`, allowed)).toBeDefined()
	})

	it('takes a default name given again without error', () => {
		const allowed = allowed_of({ ...LOCAL, allow_hosts: ['127.0.0.1', 'localhost'] })

		expect(refusal_of('localhost:7373', allowed)).toBeUndefined()
		expect(refusal_of(REBIND, allowed)).toBeDefined()
	})
})

describe('run_board_serve_host.refusal_of — the refusal', () => {
	it('names the refused Host and the flag that serves it, as plain text', () => {
		expect(refusal_of('Rebind.Attacker:8080', DEFAULTS)).toBe(
			`josh run:board: Host "Rebind.Attacker:8080" is not served. To serve it, start with --allow-host ${REBIND}\n`,
		)
	})

	it('keeps nothing between requests: the same Host gets the same answer in any order', () => {
		const first = refusal_of(REBIND, DEFAULTS)

		expect(refusal_of('localhost', DEFAULTS)).toBeUndefined()
		expect(refusal_of(REBIND, DEFAULTS)).toBe(first)
		expect(DEFAULTS).toStrictEqual([...DEFAULT_ALLOWED_HOSTS, '127.0.0.1'])
	})
})
