import { run_board_sound_cue_file } from '#scripts/run/board/sound/run-board-sound-cue-file'
import type { Playing, StartHandlers } from '#scripts/run/board/sound/run-board-sound-player'
import { run_board_sound_wav } from '#scripts/run/board/sound/run-board-sound-wav'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Play } from './run-board-web-audio'
import { run_board_sound_player } from './run-board-web-sound-player'
import { run_board_sound_store } from './run-board-web-sound-store'

// joshuafolkken/kit#9182: the board's player in a browser plays a sound by the key the browser's store
// handed out, through the page's audio; its `exit` is told once, as the audio ends it or at its `kill`.
// The cache picks the browser's store here as the bundle does (`scripts/build/build-board-web.ts`).

vi.mock('../sound/run-board-sound-store', async () => await import('./run-board-web-sound-store'))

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

const RATE = 8000
const KEY =
	run_board_sound_wav.resolved_samples({
		name: 'ding',
		key: '',
		sample_rate: RATE,
		render: () => new Int16Array([1]),
	}) ?? ''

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

	it('asks the store to read a sound a coming frame may start ahead of its play', () => {
		const used = vi.spyOn(run_board_sound_store, 'used')

		run_board_sound_player.warm(KEY)

		expect(used).toHaveBeenCalledWith(KEY)
	})

	it('finds no cue the store does not hold, and makes none', () => {
		expect(run_board_sound_player.cue_file('alert')).toBeUndefined()
		expect(run_board_sound_player.cue_file('alert')).toBeUndefined()
	})

	it('names each cue a key of its own, as a preparer made it', () => {
		run_board_sound_cue_file.made()

		expect(run_board_sound_player.cue_file('launch')).toMatch(
			/^web-sound:launch-[\da-f]{12}\.wav$/u,
		)
	})

	it('plays the samples the sound rendered, at its rate', () => {
		run_board_sound_player.start(KEY, heard().handlers)

		expect(plays[0]?.sound.sample_rate).toBe(RATE)
		expect([...(plays[0]?.sound.samples ?? [])]).toStrictEqual([1])
	})
})
