import { describe, expect, it } from 'vitest'
import { run_board_serve_option } from './run-board-serve-option'

const { HOST_FLAG, LOCAL_HOST, SERVE_FLAG, split } = run_board_serve_option
const PORT = '7373'
const ADDRESS = '0.0.0.0'

describe('run_board_serve_option.split', () => {
	it('serves nothing without `--serve`, the arguments left as they are', () => {
		expect(split(['--theme', 'wopr'])).toStrictEqual({
			serve: undefined,
			argv: ['--theme', 'wopr'],
		})
	})

	it('listens on this machine alone unless `--host` names another address', () => {
		expect(split([SERVE_FLAG, PORT, '--sound', 'on'])).toStrictEqual({
			serve: { port: Number(PORT), host: LOCAL_HOST },
			argv: ['--sound', 'on'],
		})
		expect(split([HOST_FLAG, ADDRESS, SERVE_FLAG, PORT])).toStrictEqual({
			serve: { port: Number(PORT), host: ADDRESS },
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
