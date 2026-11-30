import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Playing, StartHandlers } from './run-board-sound-player'
import type { Play } from './run-board-web-audio'
import { run_board_sound_player } from './run-board-web-sound-player'
import { run_board_sound_wav } from './run-board-web-sound-wav'

// joshuafolkken/kit#9182: the board's player in a browser plays a sound by the key the browser's wav
// handed out, through the page's audio; its `exit` is told once, as the audio ends it or at its `kill`.

const { plays, stop, stop_all } = vi.hoisted(() => ({
	plays: [] as Array<Play>,
	stop: vi.fn(),
	stop_all: vi.fn(),
}))

vi.mock('./run-board-web-audio', () => ({
	run_board_web_audio: {
		play: (given: Play) => {
			plays.push(given)

			return stop
		},
		stop_all,
	},
}))

const KEY = run_board_sound_wav.cached_samples('ding', new Int16Array([1]), 8000) ?? ''

interface Heard {
	handlers: StartHandlers
	playing: Array<Playing>
	failed: ReturnType<typeof vi.fn>
}

function heard(): Heard {
	const playing: Array<Playing> = []
	const failed = vi.fn()

	return {
		handlers: {
			started: (child) => {
				playing.push(child)
			},
			failed,
		},
		playing,
		failed,
	}
}

function exits_of(child: Playing | undefined): ReturnType<typeof vi.fn> {
	const exited = vi.fn()

	child?.on('exit', exited)

	return exited
}

beforeEach(() => {
	plays.length = 0
})

describe('run_board_web_sound_player.start and loop', () => {
	it('plays the sound a key names once, or looped', () => {
		run_board_sound_player.start(KEY, heard().handlers)
		run_board_sound_player.loop(KEY, heard().handlers)

		expect(plays.map((play) => [play.key, play.is_loop])).toStrictEqual([
			[KEY, false],
			[KEY, true],
		])
	})

	it('fails a key the browser’s wav did not hand out', () => {
		const { handlers, failed } = heard()

		run_board_sound_player.start('sounds/ding.wav', handlers)

		expect(failed).toHaveBeenCalledOnce()
		expect(plays).toStrictEqual([])
	})
})

describe('run_board_web_sound_player — a sound’s exit', () => {
	it('tells its exit once as the audio ends it', () => {
		const { handlers, playing } = heard()

		run_board_sound_player.start(KEY, handlers)
		const exited = exits_of(playing[0])

		plays[0]?.ended()
		plays[0]?.ended()

		expect(exited).toHaveBeenCalledOnce()
	})

	it('stops the audio and tells its exit at its kill', () => {
		const { handlers, playing } = heard()

		run_board_sound_player.start(KEY, handlers)
		const exited = exits_of(playing[0])

		playing[0]?.kill()

		expect(stop).toHaveBeenCalledOnce()
		expect(exited).toHaveBeenCalledOnce()
	})

	// The audio drops a sound told before the page's gesture, ending it before its `started` returns.
	it('tells the exit of a sound the audio ended before it was listened to', () => {
		const { handlers, playing } = heard()

		run_board_sound_player.start(KEY, handlers)
		plays[0]?.ended()

		expect(exits_of(playing[0])).toHaveBeenCalledOnce()
	})
})

describe('run_board_web_sound_player — what a browser has no process for', () => {
	it('stops every sound through the audio, and opens, waits for and closes nothing', () => {
		run_board_sound_player.stop_all()
		run_board_sound_player.close()

		expect(stop_all).toHaveBeenCalledTimes(2)
		expect([run_board_sound_player.opening(), run_board_sound_player.prepare()]).toStrictEqual([
			undefined,
			undefined,
		])
	})

	it('synthesizes a sound a coming frame may start, ahead of its play', () => {
		const render = vi.fn(() => new Int16Array([1]))
		const key =
			run_board_sound_wav.resolved_samples({ name: 'row', key: 'k', sample_rate: 8000, render }) ??
			''

		run_board_sound_player.warm(key)
		run_board_sound_player.warm('sounds/none.wav')

		expect(render).toHaveBeenCalledOnce()
	})

	it('names each cue a key of its own', () => {
		expect(run_board_sound_player.cue_file('launch')?.startsWith('web-sound:launch:')).toBe(true)
	})
})
