import { describe, expect, it, vi } from 'vitest'
import { run_board_sound_desk, type BoardPlayer } from './run-board-sound-desk'
import { run_board_sound_player, type Playing, type StartHandlers } from './run-board-sound-player'

// joshuafolkken/kit#9182: every sound a live board makes goes through its player's desk — what plays,
// what a frame ranked and the trills kept per player, so one player's sounds never cut another's.

const { HOST, QUIET, desk_of, flush, hush, played, ranked, warmed } = run_board_sound_desk
const LOW = 1
const HIGH = 2

interface Recorded {
	player: BoardPlayer
	started: Array<string>
	exits: Array<() => void>
}

// A player that records each sound it starts, and holds each sound's exit for the test to tell.
function recorded(): Recorded {
	const started: Array<string> = []
	const exits: Array<() => void> = []

	function start(file: string, handlers: StartHandlers): void {
		started.push(file)
		const child: Playing = {
			on: (_event, listener) => {
				exits.push(() => listener())
			},
			unref: vi.fn(),
			kill: vi.fn(),
		}

		handlers.started(child)
	}

	const player: BoardPlayer = {
		start,
		loop: start,
		stop_all: vi.fn(),
		close: vi.fn(),
		prepare: vi.fn(),
		opening: () => undefined,
		delay_ms: () => 0,
		warm: vi.fn(),
	}

	return { player, started, exits }
}

describe('run_board_sound_desk.desk_of', () => {
	it('keeps one desk per player, this machine’s where a board names none', () => {
		const { player } = recorded()

		expect(desk_of(player)).toBe(desk_of(player))
		expect(desk_of(player)).not.toBe(desk_of())
		expect(desk_of().player).toBe(HOST)
	})
})

describe('run_board_sound_desk.played', () => {
	it('starts a sound once and lets it go, nothing for no file', () => {
		const { player, started } = recorded()
		const start = vi.spyOn(player, 'start')

		played(desk_of(player), 'ding')
		played(desk_of(player), undefined)

		expect(started).toStrictEqual(['ding'])
		expect(start).toHaveBeenCalledWith('ding', QUIET)
	})
})

describe('run_board_sound_desk.ranked and flush', () => {
	it('starts a ranked sound only at the frame’s flush, held until it ends', () => {
		const { player, started, exits } = recorded()
		const desk = desk_of(player)

		ranked(desk, 'event', LOW)
		expect(started).toStrictEqual([])
		flush(desk)
		expect([started, desk.held.size]).toStrictEqual([['event'], 1])
		for (const exit of exits) exit()
		expect(desk.held.size).toBe(0)
	})

	it('keeps a lower sound silent under a higher one playing or due', () => {
		const { player, started } = recorded()
		const desk = desk_of(player)

		ranked(desk, 'alert', HIGH)
		ranked(desk, 'event', LOW)
		flush(desk)
		ranked(desk, 'later', LOW)
		flush(desk)

		expect(started).toStrictEqual(['alert'])
	})

	it('ends every sound before a higher one, the trills hushed with them', () => {
		const { player, started } = recorded()
		const desk = desk_of(player)
		const trill = { hush: vi.fn() }

		ranked(desk, 'event', LOW)
		desk.trills.add(trill)
		ranked(desk, 'alert', HIGH)
		flush(desk)

		expect(started).toStrictEqual(['alert'])
		expect(trill.hush).toHaveBeenCalledOnce()
		expect(player.stop_all).toHaveBeenCalledTimes(2)
	})
})

describe('run_board_sound_desk.hush and warmed', () => {
	it('drops the sounds a frame ranked and has not started', () => {
		const { player, started } = recorded()
		const desk = desk_of(player)

		ranked(desk, 'event', LOW)
		hush(desk)
		flush(desk)

		expect(started).toStrictEqual([])
	})

	it('hands this machine’s player the sound to warm, read as it is called', () => {
		const warm = vi.spyOn(run_board_sound_player, 'warm')

		warmed(desk_of(), 'event')

		expect(warm).toHaveBeenCalledWith('event')
		warm.mockRestore()
	})

	it('tells the player a sound a coming frame may start, handing the file back', () => {
		const { player } = recorded()

		expect(warmed(desk_of(player), 'trill')).toBe('trill')
		expect(warmed(desk_of(player), undefined)).toBeUndefined()
		expect(player.warm).toHaveBeenCalledOnce()
	})
})
