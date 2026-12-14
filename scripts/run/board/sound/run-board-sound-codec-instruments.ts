import { run_board_sound_codec_cue_alert } from './run-board-sound-codec-cue-alert'
import { run_board_sound_codec_cue_alert_whine } from './run-board-sound-codec-cue-alert-whine'
import { run_board_sound_codec_cue_bang } from './run-board-sound-codec-cue-bang'
import { run_board_sound_codec_cue_blackout } from './run-board-sound-codec-cue-blackout'
import { run_board_sound_codec_cue_call } from './run-board-sound-codec-cue-call'
import { run_board_sound_codec_cue_close_top } from './run-board-sound-codec-cue-close-top'
import { run_board_sound_codec_cue_confirm } from './run-board-sound-codec-cue-confirm'
import { run_board_sound_codec_cue_confirm_on } from './run-board-sound-codec-cue-confirm-on'
import { run_board_sound_codec_cue_countdown } from './run-board-sound-codec-cue-countdown'
import { run_board_sound_codec_cue_drop } from './run-board-sound-codec-cue-drop'
import { run_board_sound_codec_cue_hiss } from './run-board-sound-codec-cue-hiss'
import { run_board_sound_codec_cue_josh } from './run-board-sound-codec-cue-josh'
import { run_board_sound_codec_cue_josh_1 } from './run-board-sound-codec-cue-josh-1'
import { run_board_sound_codec_cue_josh_2 } from './run-board-sound-codec-cue-josh-2'
import { run_board_sound_codec_cue_over_whine_dry } from './run-board-sound-codec-cue-over-whine-dry'
import { run_board_sound_codec_cue_po } from './run-board-sound-codec-cue-po'
import { run_board_sound_codec_cue_qb3 } from './run-board-sound-codec-cue-qb3'
import { run_board_sound_codec_cue_qb5 } from './run-board-sound-codec-cue-qb5'
import { run_board_sound_codec_cue_radar_clear } from './run-board-sound-codec-cue-radar-clear'
import { run_board_sound_codec_cue_select } from './run-board-sound-codec-cue-select'
import { run_board_sound_codec_cue_whine } from './run-board-sound-codec-cue-whine'
import type { ChipNote } from './run-board-sound-codec-spu'

// The codec cues fitted as console instruments (`run-board-sound-codec-console.ts`), the PS1 SPU way:
// each instrument measured once from its cleanest clip as one sample (its harmonic recipe at its
// native rate, its event-locked grain), each cue that instrument keyed on as a note (a speed, a glide,
// an envelope, a length). Read in scratch codec-fit (2026-12-09): a recipe is each partial's
// energy-weighted RMS share of the partials' summed amplitude along the clip, so the timbre stays one
// sample's while the note glides; an envelope is that summed amplitude, its knots kept where a straight
// line misses by over 8% of its peak on linear amplitude. Each cue by its name (`CHIPS`), so a sound
// set plays the fitted notes (`run-board-sound-palettes-codec.ts`). Computed, never recorded.
// Each cue's instruments sit in its own file (`run-board-sound-codec-cue-<cue>.ts`), the parts more
// than one cue shares in `run-board-sound-codec-instruments-common.ts`: one cue's work reads its file
// and the common parts only.

// The cues played on the SPU itself (`run-board-sound-codec-spu.ts`) by the sound demo's names, each
// its chip the user approved by ear, every sound set alike (set into SOUND 1 too on the user's order,
// 2026-12-10): the whines, the static, the call's ring, the radar clearing, the countdown, the shot
// with less data (SMALL_BANG_CHIP), both confirms as the clean rips have them (CONFIRM_ON_RIP_CHIP,
// CONFIRM_RIP_CHIP), the row's chime with its spark (QB5_SPARK_CHIP), the progress's end with its
// whine as a harmonic tone (CLOSE_CLEAR_CHIP), the select in the clean rips' coding (SELECT_RIP_CHIP)
// and the alert with its clip's grit (ALERT_GRIT_CHIP). The NOTICE's blackout and the alert's whine
// (BLACKOUT_CHIP, ALERT_WHINE_CHIP) and the blackout's tone (PO_CHIP) are SOUND 2's alone, not yet
// heard by the user. The cries: SOUND 1's "Josh!" (JOSH_CHIP), in the sound demo; the game over's two,
// every sound set's (`run-board-sound-palettes-codec.ts` → `over_cues`), the short urgent first
// (JOSH_1_CHIP) and the long held second (JOSH_2_CHIP), both approved by ear (the user, 2026-12-13).
// The main menu's flutter and putting an item down
// (QB3_CHIP, DROP_CHIP), their measured sounds as they were (`measured_chips`), in the sound demo, the
// DROP also at the OPENING's start on SOUND 2 and SOUND 3 (the user, 2026-12-13), not yet heard by the
// user on the SPU.
const CHIPS = {
	OVER_WHINE_DRY: run_board_sound_codec_cue_over_whine_dry.OVER_DRY_CHIP,
	WHINE: run_board_sound_codec_cue_whine.OPENING_WHINE_CHIP,
	HISS: run_board_sound_codec_cue_hiss.HISS_CHIP,
	CALL: run_board_sound_codec_cue_call.RING_CHIP,
	BANG: run_board_sound_codec_cue_bang.SMALL_BANG_CHIP,
	RADAR_CLEAR: run_board_sound_codec_cue_radar_clear.RADAR_CLEAR_CHIP,
	COUNTDOWN: run_board_sound_codec_cue_countdown.COUNTDOWN_CHIP,
	CONFIRM_ON: run_board_sound_codec_cue_confirm_on.CONFIRM_ON_RIP_CHIP,
	CONFIRM: run_board_sound_codec_cue_confirm.CONFIRM_RIP_CHIP,
	QB5: run_board_sound_codec_cue_qb5.QB5_SPARK_CHIP,
	CLOSE_TOP: run_board_sound_codec_cue_close_top.CLOSE_CLEAR_CHIP,
	SELECT: run_board_sound_codec_cue_select.SELECT_RIP_CHIP,
	ALERT: run_board_sound_codec_cue_alert.ALERT_GRIT_CHIP,
	BLACKOUT: run_board_sound_codec_cue_blackout.BLACKOUT_CHIP,
	ALERT_WHINE: run_board_sound_codec_cue_alert_whine.ALERT_WHINE_CHIP,
	JOSH: run_board_sound_codec_cue_josh.JOSH_CHIP,
	PO: run_board_sound_codec_cue_po.PO_CHIP,
	JOSH_1: run_board_sound_codec_cue_josh_1.JOSH_1_CHIP,
	JOSH_2: run_board_sound_codec_cue_josh_2.JOSH_2_CHIP,
	QB3: run_board_sound_codec_cue_qb3.QB3_CHIP,
	DROP: run_board_sound_codec_cue_drop.DROP_CHIP,
} satisfies Readonly<Record<string, ReadonlyArray<ChipNote>>>

// A cue played on the SPU, by name.
type SpuCue = keyof typeof CHIPS

const run_board_sound_codec_instruments = { CHIPS }

export { run_board_sound_codec_instruments }
export type { SpuCue }
