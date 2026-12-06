import { describe, expect, it } from 'vitest'
import { local_route } from './local-route'

const BODY_PRINT_LIMIT = 4096

describe('local_route.loopback_url', () => {
	it.each(['http://127.0.0.1:7373/', 'http://localhost:5173/', 'http://[::1]:5173/'])(
		'accepts %s',
		(url) => {
			expect(local_route.loopback_url(url)?.href).toBe(url)
		},
	)

	it.each([
		'http://attacker.example/',
		'http://127.0.0.1.attacker.example/',
		'https://127.0.0.1/',
		'ws://127.0.0.1:7373/',
		'file:///etc/passwd',
		'not a url',
		undefined,
	])('refuses %s', (url) => {
		expect(local_route.loopback_url(url)).toBeUndefined()
	})
})

describe('local_route.body_lines', () => {
	it('keeps a body within the limit whole', () => {
		expect(local_route.body_lines('page')).toEqual(['page'])
	})

	it('cuts a longer body at the limit and states its full length', () => {
		const body = 'x'.repeat(BODY_PRINT_LIMIT + 1)

		expect(local_route.body_lines(body)).toEqual([
			body.slice(0, BODY_PRINT_LIMIT),
			`… (${String(body.length)} characters in all)`,
		])
	})
})
