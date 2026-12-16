import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_theme } from './run-board-theme'

// joshuafolkken/kit#7934: which theme a board takes — `--theme` over `JOSH_BOARD_THEME`, a name `--theme`
// gives that no theme has refused; joshuafolkken/kit#8917 (Issue 4-2): an alias read as the value it names.

const ENV = { [run_board_theme.THEME_ENV]: 'wopr' }
const TRACE_ENV = { [run_board_theme.THEME_ENV]: 'trace' }

describe('run_board_theme.choose', () => {
	it.each([
		{ argv: ['--theme', 'wopr', '--once'], env: {}, theme: 'wopr', rest: ['--once'] },
		{ argv: ['--once', '--theme', 'wopr'], env: {}, theme: 'wopr', rest: ['--once'] },
		{ argv: ['--once'], env: ENV, theme: 'wopr', rest: ['--once'] },
		{ argv: [], env: {}, theme: undefined, rest: [] },
		{ argv: [], env: { [run_board_theme.THEME_ENV]: '' }, theme: undefined, rest: [] },
	])('takes $theme from $argv and $env', ({ argv, env, theme, rest }) => {
		expect(run_board_theme.choose(argv, env)).toStrictEqual({ theme, argv: rest })
	})

	it.each([
		{ argv: ['--theme', 'nope'], env: ENV },
		{ argv: ['--theme'], env: ENV },
		{ argv: ['--theme', 'ghost'], env: {} },
		{ argv: ['--theme', 'WARGAMES'], env: {} },
		{ argv: ['--theme', 'josh-wopr'], env: {} },
	])('refuses a name no theme has in $argv and $env', ({ argv, env }) => {
		expect(run_board_theme.choose(argv, env)).toBeUndefined()
	})

	// joshuafolkken/kit#8354: `trace` from either place, `--theme` over `JOSH_BOARD_THEME`.
	it.each([
		{ argv: ['--theme', 'trace'], env: {}, theme: 'trace' },
		{ argv: [], env: TRACE_ENV, theme: 'trace' },
		{ argv: ['--theme', 'wopr'], env: TRACE_ENV, theme: 'wopr' },
		{ argv: ['--theme', 'trace'], env: ENV, theme: 'trace' },
	])('takes $theme with trace in $argv or $env', ({ argv, env, theme }) => {
		expect(run_board_theme.choose(argv, env)).toStrictEqual({ theme, argv: [] })
	})
})

describe('run_board_theme.choose an alias', () => {
	// A saved `JOSH_BOARD_THEME=wargames` launches as before; only the value is held.
	it.each([
		{ argv: ['--theme', 'wargames'], env: {}, theme: 'wopr' },
		{ argv: [], env: { [run_board_theme.THEME_ENV]: 'matrix' }, theme: 'trace' },
		{ argv: [], env: { [run_board_theme.THEME_ENV]: 'bttf' }, theme: 'flux' },
		{ argv: ['--theme', 'backtothefuture'], env: {}, theme: 'flux' },
		{ argv: ['--theme', 'mgs'], env: ENV, theme: 'codec' },
		{ argv: ['--theme', 'steinsgate'], env: {}, theme: 'nixie' },
		{ argv: ['--theme', 'terminator'], env: {}, theme: 'skynet' },
		{ argv: ['--theme', 'eva'], env: {}, theme: 'magi' },
	])('reads the alias in $argv or $env as $theme', ({ argv, env, theme }) => {
		expect(run_board_theme.choose(argv, env)).toStrictEqual({ theme, argv: [] })
	})
})

// A `JOSH_BOARD_THEME` saved for an add-on that is not installed draws no theme, naming the package.
describe('run_board_theme.choose a variable naming no installed theme', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('draws none, warning once with the values and the package to install', () => {
		const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
		const environment = { [run_board_theme.THEME_ENV]: 'ghost' }

		expect(run_board_theme.choose(['--once'], environment)).toStrictEqual({
			theme: undefined,
			argv: ['--once'],
		})
		expect(write.mock.calls).toStrictEqual([
			[
				'JOSH_BOARD_THEME=ghost names no theme (wopr, trace, flux, codec, nixie, skynet, magi, rk800); drawing none — install it: pnpm add -D @joshuafolkken/josh-theme-ghost\n',
			],
		])
	})

	it('still refuses `--theme` naming it, warning nothing', () => {
		const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true)

		expect(run_board_theme.choose(['--theme', 'ghost'], ENV)).toBeUndefined()
		expect(write).not.toHaveBeenCalled()
	})
})

// A saved alias names no package: the command installs the scoped package of the value it stands for.
describe('run_board_theme.install_command', () => {
	it.each([
		{ value: 'ghost', command: 'pnpm add -D @joshuafolkken/josh-theme-ghost' },
		{ value: 'eva', command: 'pnpm add -D @joshuafolkken/josh-theme-magi' },
		{ value: 'snake', command: 'pnpm add -D @joshuafolkken/josh-theme-codec' },
	])('installs $value with $command', ({ value, command }) => {
		expect(run_board_theme.install_command(value)).toBe(command)
	})
})
