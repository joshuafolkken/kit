import type { KeyInput, StopSwitch } from '#scripts/run/board/run-board-keys'
import { describe, expect, it, vi } from 'vitest'
import { run_board_theme_keys } from './run-board-theme-keys'
import { run_board_theme_layer } from './run-board-theme-layer'
import { run_board_theme_layer_fixture } from './run-board-theme-layer-fixture'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'

const CTRL_C = '\u{3}'

// A served page's power button: the quit switch the board hands its controls is Ctrl-C's — on a themed
// board the ending plays first and the board leaves once it is over, at once on a second press, and at
// once where there is no ending to play.

const { VIEW, base_canvas, ticking_run } = run_board_theme_layer_fixture
const NOW_MS = 20_000

interface Quitting {
	quit: () => void
	left: () => number
	slept: Array<number>
	// The stop switch the keys handed their controls (joshuafolkken/kit#9182), and a key chunk typed.
	switch_of: () => StopSwitch | undefined
	type: (chunk: string) => void
}

interface Held {
	quit: (() => void) | undefined
	stop: StopSwitch | undefined
	on_data: ((chunk: string) => void) | undefined
}

// A run past its opening whose theme was built over the fixture's base, so its ending has a length.
function built_run(): ThemeRun {
	const run = ticking_run(0)

	run_board_theme_layer.theme_layer(run, VIEW).draw(base_canvas(), NOW_MS)

	return run
}

// A pause that notes its length and ends at once, or never.
function sleeper(slept: Array<number>, is_endless: boolean): (ms: number) => Promise<void> {
	return async function sleep(ms: number): Promise<void> {
		slept.push(ms)
		if (is_endless) await new Promise(() => undefined)
	}
}

// The run's keys read off a keyboard whose controls keep the quit switch; `sleep` ends at once or never.
function quitting(run: ThemeRun, is_endless = false): Quitting {
	const interrupt = vi.fn()
	const slept: Array<number> = []
	const held: Held = { quit: undefined, stop: undefined, on_data: undefined }
	const keys: KeyInput = {
		is_tty: true,
		raw: vi.fn(),
		listen: (on_data) => (held.on_data = on_data),
		close: vi.fn(),
		interrupt,
		controls: { quit: (quit) => (held.quit = quit), stop: (stop) => (held.stop = stop) },
	}
	const sleep = sleeper(slept, is_endless)

	run_board_theme_keys.read_theme_keys({ keys, now: () => NOW_MS, sleep }, run, vi.fn())

	return {
		quit: () => held.quit?.(),
		left: () => interrupt.mock.calls.length,
		slept,
		switch_of: () => held.stop,
		type: (chunk) => held.on_data?.(chunk),
	}
}

describe('run_board_theme_keys.read_theme_keys — the quit switch', () => {
	it('plays the ending first and leaves once it has played its length', async () => {
		const run = built_run()
		const { quit, left, slept } = quitting(run)

		quit()

		expect(run.part?.name).toBe('ending')
		expect(left()).toBe(0)
		await vi.waitFor(() => {
			expect(left()).toBe(1)
		})
		expect(slept).toStrictEqual([run_board_theme_run.part_ms(run, 'ending')])
	})

	it('leaves at once on a second press', () => {
		const { quit, left } = quitting(built_run(), true)

		quit()
		quit()

		expect(left()).toBe(1)
	})

	it('leaves at once where no theme frame was drawn, so no ending plays', () => {
		const run = built_run()
		const { quit, left } = quitting(run, true)

		run_board_theme_run.settle(run, false)
		quit()

		expect(run.part).toBeUndefined()
		expect(left()).toBe(1)
	})
})

// joshuafolkken/kit#9182: a served page whose server stops plays the ending and holds it, the board
// never leaving; `again` starts it anew from its opening.
describe('run_board_theme_keys.read_theme_keys — the stop switch', () => {
	it('plays the ending and tells it ended once, after its length, the board not leaving', async () => {
		const run = built_run()
		const { switch_of, left, slept } = quitting(run)
		const ended = vi.fn()

		expect(switch_of()?.stop(ended)).toBe(true)
		expect(run.part?.name).toBe('ending')
		await vi.waitFor(() => {
			expect(ended).toHaveBeenCalledOnce()
		})
		expect(slept).toStrictEqual([run_board_theme_run.part_ms(run, 'ending')])
		expect(left()).toBe(0)
	})

	it('takes the keys typed during its ending, leaving nothing and ending nothing', () => {
		const run = built_run()
		const { switch_of, left, type } = quitting(run, true)
		const ended = vi.fn()

		switch_of()?.stop(ended)
		type('x')
		type('q')

		expect(run.part?.name).toBe('ending')
		expect(left()).toBe(0)
		expect(ended).not.toHaveBeenCalled()
	})

	it('is false where no theme frame was drawn, so no ending plays', () => {
		const run = built_run()
		const { switch_of } = quitting(run, true)

		run_board_theme_run.settle(run, false)

		expect(switch_of()?.stop(vi.fn())).toBe(false)
		expect(run.part).toBeUndefined()
	})
})

describe('run_board_theme_keys.read_theme_keys — the stop switch, again', () => {
	it('plays the opening, the power button playing the ending again', () => {
		const run = built_run()
		const { switch_of, quit, left } = quitting(run, true)

		switch_of()?.stop(vi.fn())
		switch_of()?.again()

		expect(run.part?.name).toBe('opening')
		quit()
		expect(run.part?.name).toBe('ending')
		expect(left()).toBe(0)
	})

	it('Ctrl-C still leaves at once on its second press after a stop', () => {
		const { switch_of, type, left } = quitting(built_run(), true)

		switch_of()?.stop(vi.fn())
		type(CTRL_C)

		expect(left()).toBe(1)
	})
})
