import type { CueName } from '#scripts/run/board/sound/run-board-sound-cues'
import { run_board_theme_host_state } from './host/run-board-theme-host-state'
import type { Channel } from './host/run-board-theme-host-types'
import { run_board_theme_defs } from './run-board-theme-defs'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'
import type { BoardTyping } from './run-board-theme-sound'

// Demo mode's sound (joshuafolkken/kit#8917): the screen plays the demo's events, so the trill and the
// typed end follow the demo's timeline — on while its NOTICE, PROGRESS or ROW text types, the typed end
// once it types through — and the board's real events, which the screen does not show, sound nothing.
// The letters type at the theme's pace, as the host types them (`run-board-theme-host-state.ts`). Out of
// demo mode the trill follows the same three places on the timeline of the board's own events.

const { state_of } = run_board_theme_host_state
const { THEME_DEFS } = run_board_theme_defs
const TYPED_CHANNELS = ['notice_text', 'progress', 'row'] as const
const UNTRILLED_PROGRESS = ['notice_text', 'row'] as const

// Whether a frame's text types, how long it still types and at what pace.
type Typing = BoardTyping

type Cue = ((name: CueName) => void) | undefined

const SILENT: Typing = { is_on: false, left_ms: 0 }

// The ms `channel`'s letters still take at its own pace.
function left_of(channel: Channel): number {
	return (channel.total - channel.length) * channel.letter_ms
}

// The typing of the longest of `channels` still typing, at its own letters' pace — the pace the
// picture types it at (`Channel.letter_ms`); silent where none types.
function longest_typing(channels: ReadonlyArray<Channel>): Typing {
	const typing = channels.filter((each) => each.is_typing)
	const [longest] = typing.toSorted((first, second) => left_of(second) - left_of(first))

	if (longest === undefined) return SILENT

	return { is_on: true, left_ms: left_of(longest), letter_ms: longest.letter_ms }
}

// The channels whose typing trills in the theme `run` shows: all three, but a PROGRESS whose theme's
// score sounds it whole (`run-board-sound-score.ts` → `Palette.progress_untrilled`).
function trilled_channels(run: ThemeRun): ReadonlyArray<(typeof TYPED_CHANNELS)[number]> {
	if (run.value === '') return TYPED_CHANNELS

	return THEME_DEFS[run.value].score.is_progress_trilled ? TYPED_CHANNELS : UNTRILLED_PROGRESS
}

// The typing the theme's frame shows at `at_ms`, of the timeline it draws — demo mode's, else the
// board's events'; silent while a part plays — its own sound is the opening's
// (`run-board-theme-sound.ts`) — or before a theme is built.
function shown_typing(run: ThemeRun, at_ms: number): Typing {
	const { built } = run

	if (built === undefined || run.part !== undefined) return SILENT
	const time = run_board_theme_run.time_at(run, at_ms)
	const timeline = run_board_theme_run.timeline_at(run, time)
	const state = state_of(built.layout, timeline, time, built.module)

	return longest_typing(trilled_channels(run).map((name) => state[name]))
}

// The demo timeline's typing at `at_ms`; silent out of demo mode.
function demo_typing(run: ThemeRun, at_ms: number): Typing {
	return run.demo === undefined ? SILENT : shown_typing(run, at_ms)
}

// What a frame types to the ear: the typing its theme shows — a board row that starts no event (a
// done, queued, waiting or decision row), or whose event shows its text whole under a higher one,
// types no letter on screen and sounds nothing. Through a part out of demo mode it is the board's own,
// which the part's sound keeps or drops (`run-board-theme-layer.ts` → `sound_typing`).
function heard(run: ThemeRun, at_ms: number, board: Typing): Typing {
	if (run.demo === undefined && run.part !== undefined) return board

	return shown_typing(run, at_ms)
}

// The board's cue, silent while `run` is in demo mode — the real event it sounds for is not on screen —
// and while a theme is shown, whose own score sounds its events instead (joshuafolkken/kit#8917).
function muted(cue: Cue, run: ThemeRun | undefined): Cue {
	if (cue === undefined || run === undefined) return cue

	return (name) => {
		if (run.demo === undefined && run.value === '') cue(name)
	}
}

const run_board_theme_demo_sound = { SILENT, demo_typing, heard, muted }

export { run_board_theme_demo_sound }
export type { Typing }
