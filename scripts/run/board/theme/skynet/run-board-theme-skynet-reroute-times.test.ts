import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_reroute_times } from './run-board-theme-skynet-reroute-times'

// The reboot's film time table (D8kezWRetKA, ms from the cut), as the user approved it.

const { FILM, is_within, next_moment, step_value, tear_shift } =
	run_board_theme_skynet_reroute_times

describe('run_board_theme_skynet_reroute_times', () => {
	it('cuts to the board 5.5 s after the cut', () => {
		expect(FILM.cut).toBe(5500)
		expect(FILM.panel).toStrictEqual({ from: 2100, whole: 2150, circuit: 2183 })
	})

	it('types REROUTE in the film’s groups, whole at 2.433 s', () => {
		expect(step_value(FILM.first.letters, 2216)).toBe(0)
		expect(step_value(FILM.first.letters, 2217)).toBe(1)
		expect(step_value(FILM.first.letters, 2300)).toBe(4)
		expect(step_value(FILM.first.letters, 2433)).toBe(7)
	})

	it('types ALTERNATE POWER from 3.017 s, whole at 3.40 s', () => {
		expect(FILM.second.at).toBe(3017)
		expect(step_value(FILM.second.letters, 3266)).toBe(5)
		expect(step_value(FILM.second.letters, 3267)).toBe(11)
		expect(step_value(FILM.second.letters, 3400)).toBe(15)
	})

	it('drops the whole text nine times, each stretch in and out', () => {
		expect(FILM.second.text_off).toHaveLength(9)
		expect(is_within(FILM.second.text_off, 3507)).toBe(false)
		expect(is_within(FILM.second.text_off, 3508)).toBe(true)
		expect(is_within(FILM.second.text_off, 3588)).toBe(false)
	})
})

describe('run_board_theme_skynet_reroute_times — the route and the instants', () => {
	it('runs the route to 0.56 of the width by 3.35 s', () => {
		expect(step_value(FILM.route, 3182)).toBe(0)
		expect(step_value(FILM.route, 3183)).toBe(0.19)
		expect(step_value(FILM.route, 3350)).toBe(0.56)
		expect(FILM.node).toBe(3400)
		expect(FILM.bright).toBe(3483)
	})

	it('returns the next instant the picture changes on', () => {
		expect(next_moment(0)).toBe(467)
		expect(next_moment(2100)).toBe(2150)
		expect(next_moment(2216.5)).toBe(2217)
		expect(next_moment(5317)).toBe(Infinity)
	})

	it('tears rows by the round of shifts', () => {
		expect(tear_shift(0, 0)).toBe(0)
		expect(tear_shift(1, 0)).toBe(5)
		expect(tear_shift(0, 3)).toBe(8)
		expect(tear_shift(9, 1)).toBe(0)
	})
})
