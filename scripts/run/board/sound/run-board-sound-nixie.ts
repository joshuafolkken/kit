import { run_board_sound_palettes_more } from './run-board-sound-palettes-more'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_shape_wav } from './run-board-sound-shape-wav'
import { run_board_sound_voice } from './run-board-sound-voice'

// The nixie theme's voices (joshuafolkken/kit#8917): a soft, low relay click a letter, a short clear
// high tone as a line settles, and a low hum rising to a high tone for the NOTICE. Rendered from the
// nixie palette's own segments (`run-board-sound-palettes-more.ts`), so the two never drift apart.

const { CLICK, RISE, SETTLE } = run_board_sound_palettes_more
const { segment_samples } = run_board_sound_voice
const { voice_wav } = run_board_sound_shape_wav
const CLICK_PEAK = 0.25
const SETTLE_PEAK = 0.2
const NOTICE_PEAK = 0.2

function click(): Samples {
	return segment_samples(CLICK)
}

function settle(): Samples {
	return segment_samples(SETTLE)
}

function rise(): Samples {
	return run_board_sound_shape.joined(...RISE.map((segment) => segment_samples(segment)))
}

function typing_wav(letter_ms: number, directory?: string): string | undefined {
	const voice = { name: 'nixie-typing', peak: CLICK_PEAK, part: click }

	return run_board_sound_shape_wav.typing_wav(voice, letter_ms, directory)
}

function typed_wav(directory?: string): string | undefined {
	return voice_wav({ name: 'nixie-typed', key: '', peak: SETTLE_PEAK, render: settle }, directory)
}

function notice_wav(directory?: string): string | undefined {
	return voice_wav({ name: 'nixie-notice', key: '', peak: NOTICE_PEAK, render: rise }, directory)
}

const run_board_sound_nixie = { click, notice_wav, rise, settle, typed_wav, typing_wav }

export { run_board_sound_nixie }
