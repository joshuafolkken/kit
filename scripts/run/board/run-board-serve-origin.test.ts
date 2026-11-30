import { describe, expect, it } from 'vitest'
import { run_board_serve } from './run-board-serve'

// joshuafolkken/kit#9182: a page from another site must not type a served board's keys — its socket is
// taken only from the server's own origin, or from a client that names none (no browser).

const { is_own_origin } = run_board_serve
const HOST = '127.0.0.1:7373'

describe('run_board_serve.is_own_origin', () => {
	it('takes the page the server itself served', () => {
		expect(is_own_origin(`http://${HOST}`, HOST)).toBe(true)
	})

	it('takes a client that names no origin, as no browser does', () => {
		expect(is_own_origin(undefined, HOST)).toBe(true)
	})

	it.each([
		['another site', 'https://example.com'],
		['another port of this machine', 'http://127.0.0.1:8080'],
		['an origin that is no address', 'null'],
	])('refuses %s', (_name, origin) => {
		expect(is_own_origin(origin, HOST)).toBe(false)
	})

	it('refuses every origin where the request names no host', () => {
		expect(is_own_origin(`http://${HOST}`, undefined)).toBe(false)
	})
})
