import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_board_look, type BoardLook, type LookChoice } from './run-board-look'

const { start } = vi.hoisted(() => ({ start: vi.fn() }))

vi.mock('./serve/run-board-serve', () => ({ run_board_serve: { start } }))

const { choice_of, draw_chosen } = run_board_look
const PORT = 7373
const SERVE = { port: PORT, host: '127.0.0.1' }
const URL = `http://127.0.0.1:${String(PORT)}/`

function chosen(argv: Array<string>): LookChoice {
	const choice = choice_of(argv)

	if ('refusal' in choice) throw new Error(`refused: ${choice.refusal}`)

	return choice
}

beforeEach(() => {
	vi.stubEnv('JOSH_BOARD_THEME', '')
	vi.stubEnv('JOSH_BOARD_ICONS', '')
})

afterEach(() => {
	vi.unstubAllEnvs()
	vi.restoreAllMocks()
})

describe('run_board_look.choice_of', () => {
	it('takes the theme, the sound and the serving off the arguments', () => {
		const choice = chosen(['--theme', 'wopr', '--sound', 'off', '--serve', String(PORT)])

		expect(choice).toMatchObject({ look: { theme: 'wopr', is_sound_on: false }, serve: SERVE })
		expect(choice.argv).toStrictEqual([])
	})

	it('leaves a mode’s flag for the command, serving nothing', () => {
		expect(chosen(['--once'])).toMatchObject({ argv: ['--once'], serve: undefined })
	})

	it('refuses `--serve` beside a mode’s flag, and a port that is none', () => {
		expect(choice_of(['--serve', String(PORT), '--once'])).toStrictEqual({ refusal: '' })
		expect(choice_of(['--serve', 'nope'])).toStrictEqual({ refusal: '' })
	})

	it('draws no theme where the variable names none, warning on stderr', () => {
		vi.stubEnv('JOSH_BOARD_THEME', 'nope')
		const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true)

		expect(chosen(['--once']).look.theme).toBeUndefined()
		expect(write).toHaveBeenCalledWith(
			expect.stringContaining('pnpm add -D @joshuafolkken/josh-theme-nope'),
		)
	})

	it('never reads the theme variable for `--chat` or `--every`', () => {
		vi.stubEnv('JOSH_BOARD_THEME', 'nope')

		expect(chosen([run_board_look.CHAT_FLAG]).look.theme).toBeUndefined()
	})
})

// A draw that records the look it was handed.
function draw_spy(): ReturnType<typeof vi.fn<(look: BoardLook) => Promise<void>>> {
	return vi.fn<(look: BoardLook) => Promise<void>>().mockResolvedValue(undefined)
}

describe('run_board_look.draw_chosen', () => {
	const SERVED_ARGV = ['--serve', String(PORT)]

	it('draws a terminal board with its look, answering success', async () => {
		const choice = chosen([])
		const draw = draw_spy()

		await expect(draw_chosen(choice, draw)).resolves.toBe(0)
		expect(draw).toHaveBeenCalledWith(choice.look)
		expect(start).not.toHaveBeenCalled()
	})

	it('draws a served board on the browsers, saying the address first', async () => {
		const served = { surface: { is_tty: true }, watch: vi.fn(), url: URL }
		const said = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
		const draw = draw_spy()
		const choice = chosen(SERVED_ARGV)

		start.mockResolvedValueOnce(served)
		await expect(draw_chosen(choice, draw)).resolves.toBe(0)
		expect(said).toHaveBeenCalledWith(`run:board is served at ${URL}\n`)
		expect(draw.mock.calls[0]?.[0]).toMatchObject({ surface: served.surface, watch: served.watch })
	})

	it('says why the port could not be bound and draws nothing, answering failure', async () => {
		const failure = `cannot serve 127.0.0.1:${String(PORT)}: in use`
		const told = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
		const draw = draw_spy()
		const choice = chosen(SERVED_ARGV)

		start.mockResolvedValueOnce({ failure })
		await expect(draw_chosen(choice, draw)).resolves.toBe(1)
		expect(told).toHaveBeenCalledWith(`${failure}\n`)
		expect(draw).not.toHaveBeenCalled()
	})
})
