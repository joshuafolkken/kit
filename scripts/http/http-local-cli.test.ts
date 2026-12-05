import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { implementation_shell } from '#scripts/hooks/implementation-shell'
import { COMMAND_MAP } from '#scripts/josh/josh-command-map'
import { egress_guard } from '#scripts/rules/egress-guard'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { http_local_cli } from './http-local-cli'

// joshuafolkken/kit#9425: the route the hooks name for an HTTP check of this machine has to pass the
// next hook and reach a real local server; any other host stays refused before a request is made.
const PAGE = '<!doctype html><title>board</title>'
const OFF_MACHINE = 'http://attacker.example/'
const ROUTE_IN_TEXT = /`(?<route>pnpm josh (?<name>[\w:]+)) <url>`/u
const SERVER: { instance?: Server; base: string } = { base: '' }

const BODY_PRINT_LIMIT = 4096
const LONG_PAGE = 'x'.repeat(BODY_PRINT_LIMIT + 1)

function answer(request_url: string | undefined): {
	status: number
	headers: Record<string, string>
	body: string
} {
	if (request_url === '/away') {
		return { status: 302, headers: { location: OFF_MACHINE }, body: PAGE }
	}

	if (request_url === '/long') return { status: 200, headers: {}, body: LONG_PAGE }

	return { status: 200, headers: { 'content-type': 'text/html' }, body: PAGE }
}

beforeAll(async () => {
	const server = createServer((request, response) => {
		const { status, headers, body } = answer(request.url)

		response.writeHead(status, headers).end(body)
	})

	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
	SERVER.instance = server
	SERVER.base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`
})

afterAll(async () => {
	await new Promise((resolve) => SERVER.instance?.close(resolve))
})

afterEach(() => {
	vi.restoreAllMocks()
})

function route_of(text: string): { route: string; name: string } {
	const { route = '', name = '' } = ROUTE_IN_TEXT.exec(text)?.groups ?? {}

	return { route, name }
}

describe('http:local — the route the hooks name, end to end', () => {
	const texts = {
		egress: egress_guard.EGRESS_REASON,
		scratch: implementation_shell.refusal('node .josh/tmp/scratch/x/check.mjs') ?? '',
	}

	it.each(Object.entries(texts))(
		'the %s refusal names a route that passes and serves',
		async (_label, text) => {
			const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
			const { route, name } = route_of(text)
			const command = `${route} ${SERVER.base}/`

			expect(egress_guard.is_egress(command)).toBe(false)
			expect(implementation_shell.refusal(command)).toBeUndefined()
			expect(COMMAND_MAP[name]?.script).toBe('scripts/http/http-local-cli.ts')
			expect(await http_local_cli.run([`${SERVER.base}/`])).toBe(0)
			expect(info).toHaveBeenCalledWith(PAGE)
		},
	)
})

describe('http:local — loopback only', () => {
	it.each([
		OFF_MACHINE,
		'http://127.0.0.1.attacker.example/',
		'https://127.0.0.1/',
		'file:///etc/passwd',
		'not a url',
	])('refuses %s before any request', async (url) => {
		const fetch_spy = vi.spyOn(globalThis, 'fetch')

		vi.spyOn(console, 'error').mockImplementation(() => undefined)

		expect(await http_local_cli.run([url])).toBe(1)
		expect(fetch_spy).not.toHaveBeenCalled()
	})

	it('accepts localhost and [::1] spellings', () => {
		expect(http_local_cli.loopback_url('http://localhost:5173/')).toBeDefined()
		expect(http_local_cli.loopback_url('http://[::1]:5173/')).toBeDefined()
	})

	it('prints a redirect off the machine without following it', async () => {
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)

		expect(await http_local_cli.run([`${SERVER.base}/away`])).toBe(1)
		expect(info).toHaveBeenCalledWith(`location (not followed): ${OFF_MACHINE}`)
		expect(error).not.toHaveBeenCalled()
	})

	it('reports a refused connection and exits 1', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined)

		expect(await http_local_cli.run(['http://127.0.0.1:1/'])).toBe(1)
	})
})

describe('http:local — body print limit', () => {
	it('prints a long body up to the limit, then its full length', async () => {
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)

		expect(await http_local_cli.run([`${SERVER.base}/long`])).toBe(0)
		expect(info).toHaveBeenCalledWith(LONG_PAGE.slice(0, BODY_PRINT_LIMIT))
		expect(info).toHaveBeenCalledWith(`… (${String(LONG_PAGE.length)} characters in all)`)
	})
})

describe('http:local — main sets the exit code', () => {
	afterEach(() => {
		process.exitCode = undefined
	})

	it.each([
		[`/`, 0],
		[`/away`, 1],
	])('GET %s leaves exit code %i', async (request_path, code) => {
		vi.spyOn(console, 'info').mockImplementation(() => undefined)

		await http_local_cli.main([`${SERVER.base}${request_path}`])

		expect(process.exitCode).toBe(code)
	})
})
