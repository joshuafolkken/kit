import { describe, expect, it, vi } from 'vitest'
import { run_board_serve_option } from './run-board-serve-option'

const { ALLOW_HOST_FLAG, HOST_FLAG, LOCAL_HOST, SERVE_FLAG, split } = run_board_serve_option
const PORT = '7373'
const ADDRESS = '0.0.0.0'
const TUNNEL_NAME = 'board.example.org'
const WILDCARD = '*.example.com'

describe('run_board_serve_option.split', () => {
	it('serves nothing without `--serve`, the arguments left as they are', () => {
		expect(split(['--theme', 'wopr'])).toStrictEqual({
			serve: undefined,
			argv: ['--theme', 'wopr'],
		})
	})

	it('listens on this machine alone unless `--host` names another address', () => {
		expect(split([SERVE_FLAG, PORT, '--sound', 'on'])).toStrictEqual({
			serve: { port: Number(PORT), host: LOCAL_HOST, allow_hosts: [] },
			argv: ['--sound', 'on'],
		})
		expect(split([HOST_FLAG, ADDRESS, SERVE_FLAG, PORT])).toStrictEqual({
			serve: { port: Number(PORT), host: ADDRESS, allow_hosts: [] },
			argv: [],
		})
	})

	it('takes port 0 as a free port the system picks', () => {
		expect(split([SERVE_FLAG, '0'])?.serve?.port).toBe(0)
	})

	it.each([
		{ name: 'a port that is no number', argv: [SERVE_FLAG, 'http'] },
		{ name: 'a port past the last one', argv: [SERVE_FLAG, '65536'] },
		{ name: 'a `--serve` that ends the arguments', argv: [SERVE_FLAG] },
		{ name: 'a `--host` naming nothing', argv: [SERVE_FLAG, PORT, HOST_FLAG, ''] },
		{ name: 'a `--host` with no `--serve`', argv: [HOST_FLAG, ADDRESS] },
	])('refuses $name', ({ argv }) => {
		expect(split(argv)).toBeUndefined()
	})
})

// joshuafolkken/kit#9232: the names a served board answers to beyond its defaults.
describe('run_board_serve_option.split — `--allow-host`', () => {
	it('takes every name in order, exact and wildcard alike', () => {
		const argv = [SERVE_FLAG, PORT, ALLOW_HOST_FLAG, TUNNEL_NAME, ALLOW_HOST_FLAG, WILDCARD]

		expect(split([...argv, '--sound', 'off'])).toStrictEqual({
			serve: { port: Number(PORT), host: LOCAL_HOST, allow_hosts: [TUNNEL_NAME, WILDCARD] },
			argv: ['--sound', 'off'],
		})
	})

	it('reads no allowed name from the environment', () => {
		vi.stubEnv('JOSH_BOARD_ALLOW_HOST', TUNNEL_NAME)

		expect(split([SERVE_FLAG, PORT])?.serve?.allow_hosts).toStrictEqual([])
		vi.unstubAllEnvs()
	})

	it.each([
		{ name: 'with no `--serve`', argv: [ALLOW_HOST_FLAG, TUNNEL_NAME] },
		{ name: 'naming nothing', argv: [SERVE_FLAG, PORT, ALLOW_HOST_FLAG, ''] },
		{ name: 'that ends the arguments', argv: [SERVE_FLAG, PORT, ALLOW_HOST_FLAG] },
		{ name: 'of a bare `*`', argv: [SERVE_FLAG, PORT, ALLOW_HOST_FLAG, '*'] },
		{ name: 'of `*` with no `.`', argv: [SERVE_FLAG, PORT, ALLOW_HOST_FLAG, '*foo'] },
		{ name: 'of `*.` with no suffix', argv: [SERVE_FLAG, PORT, ALLOW_HOST_FLAG, '*.'] },
		{ name: 'with `*` inside', argv: [SERVE_FLAG, PORT, ALLOW_HOST_FLAG, 'a.*.example.com'] },
	])('refuses an `--allow-host` $name', ({ argv }) => {
		expect(split(argv)).toBeUndefined()
	})
})
