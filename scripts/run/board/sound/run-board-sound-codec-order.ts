// Every sound the codec palette plays alone (`run-board-sound-palettes-codec.ts` → `sounds_of`), in
// the sound demo's order (`run-board-theme-sound-demo.ts`): the user's list first. Kept apart from the
// palette, so the sound demo's keys and footer read the names without the palette's renderers and WAV
// writer (the theme testing entry carries the demo, never a file writer).
const SOUND_ORDER: ReadonlyArray<string> = [
	'HISS',
	'BANG',
	'RADAR_CLEAR',
	'SELECT',
	'WHINE',
	'OVER_WHINE',
	'CALL',
	'ALERT',
	'CONFIRM_ON',
	'CONFIRM',
	'TICK',
	'COUNTDOWN',
	'TRILL',
	'QB5',
	'CLOSE_TOP',
	'BLACKOUT',
	'ALERT_WHINE',
	'JOSH',
	'PO',
	'QB3',
	'DROP',
	'JOSH_1',
	'JOSH_2',
]

const run_board_sound_codec_order = { SOUND_ORDER }

export { run_board_sound_codec_order }
