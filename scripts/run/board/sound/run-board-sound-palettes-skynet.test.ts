import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { describe, expect, it } from 'vitest'
import { run_board_sound_palettes_skynet } from './run-board-sound-palettes-skynet'
import { run_board_sound_skynet_ending_cues } from './run-board-sound-skynet-ending-cues'
import { run_board_sound_skynet_film } from './run-board-sound-skynet-film'
import { run_board_sound_skynet_fixture } from './run-board-sound-skynet-fixture'
import { run_board_sound_skynet_hud } from './run-board-sound-skynet-hud'
import { run_board_sound_skynet_notice } from './run-board-sound-skynet-notice'
import { run_board_sound_skynet_opening } from './run-board-sound-skynet-opening'
import { run_board_sound_skynet_row } from './run-board-sound-skynet-row'

// The skynet palette: each event's film sound on its own time line, the opening's and the ending's
// sequences, and silence where the film has none. Computed in memory; nothing is written or played.

const { SKYNET, SKYNET_VOICES } = run_board_sound_palettes_skynet
const { TICK_MS, PEAK_TICKS, NOTICE_END } = run_board_theme_host_state
const ROW = run_board_sound_skynet_row
const NOTICE = run_board_sound_skynet_notice
const SILENT = { peak: 0, layers: [] }
const { heard } = run_board_sound_skynet_fixture

describe('run_board_sound_palettes_skynet.SKYNET notice', () => {
	it('calls, peaks and closes with the films’ sounds over the HUD bed', () => {
		const { notice } = SKYNET

		expect([notice.call, notice.peak, notice.close]).toStrictEqual([
			NOTICE.CALL,
			NOTICE.PEAK,
			NOTICE.CLOSE,
		])
		expect(notice.bed).toMatchObject({ peak: NOTICE.BED_PEAK, from_gain: 0.5 })
		expect(notice.bed.own?.(100)).toStrictEqual(run_board_sound_skynet_hud.bed(100))
	})

	it('cues the cursor, the uncovered blinks and the vision’s tone to the NOTICE’s end', () => {
		const notice_ms = (PEAK_TICKS + NOTICE_END - 1) * TICK_MS

		expect(heard(SKYNET.notice.cues)).toStrictEqual(
			heard([
				...NOTICE.cursor_cues(),
				...NOTICE.blink_cues(),
				...run_board_sound_skynet_hud.vision_cues(notice_ms, undefined, NOTICE.VISION_PEAK),
			]),
		)
	})
})

describe('run_board_sound_palettes_skynet.SKYNET row and progress', () => {
	it('lays the blips and the vision’s tone under a row to the end of its ring', () => {
		const letters = 30
		const vision_ms = letters * TICK_MS + ROW.RING_MS

		expect(heard(SKYNET.row.beats?.(letters, ''))).toStrictEqual(
			heard([
				...ROW.row_beats(),
				...run_board_sound_skynet_hud.vision_cues(vision_ms, undefined, ROW.ROW_VISION),
			]),
		)
		expect(SKYNET.row).toMatchObject({
			start: ROW.ROW_START,
			end: ROW.ROW_END,
			ring_ms: ROW.RING_MS,
		})
	})

	it('runs the vision’s tone under PROGRESS at its level beside the tick', () => {
		expect(heard(SKYNET.progress_cues?.(12))).toStrictEqual(
			heard(run_board_sound_skynet_hud.vision_cues(12 * TICK_MS)),
		)
		expect(SKYNET.progress_end).toBe(run_board_sound_skynet_film.TYPED_END)
	})
})

describe('run_board_sound_palettes_skynet.SKYNET opening and ending', () => {
	it('plays the reboot and the shutdown on the film’s own timelines', () => {
		expect(SKYNET.opening_cues).toBe(run_board_sound_skynet_opening.OPENING_CUES)
		expect(SKYNET.ending_cues).toBe(run_board_sound_skynet_ending_cues.ENDING_CUES)
	})

	it('stays silent where the film has no sound: appearing, vanishing and under the parts', () => {
		expect([SKYNET.appear, SKYNET.vanish]).toStrictEqual([SILENT, SILENT])
		expect(SKYNET.part_bed).toStrictEqual({ peak: 0, from_gain: 1 })
		expect(SKYNET.name).toBe('skynet')
	})

	it('types and ends a line in the films’ voices', () => {
		expect(Object.keys(SKYNET_VOICES)).toStrictEqual(['typing_wav', 'typed_wav'])
	})
})
