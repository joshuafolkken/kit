import type { Reverb } from './run-board-sound-reverb'

// The reverb the user hears on the codec's OPENING and ENDING, set by ear, not measured (the clips carry
// no reverb to read), in three strengths for the user to choose between by ear: demo mode's `r` steps
// the one in force through none and the three and back (`run-board-demo-switches.ts`), its first set by
// `JOSH_BOARD_CODEC_REVERB=light|medium|strong`, none where it is unset or names no strength. Each
// strength's tracks are WAVs of their own (`run-board-sound-score.ts` → `part_key`), and a preparer's
// ask carries the one it was asked with (`run-board-sound-prepare-ask.ts` → `part_ask`), so a thread
// of its own renders the strength the board plays.

const REVERB_ENV = 'JOSH_BOARD_CODEC_REVERB'
// The theme whose palette lays the reverb (`run-board-sound-palettes-codec.ts` → `part_reverbs`).
const REVERB_THEME = 'codec'
const NO_REVERB = 'none'
const CODEC_REVERBS: Readonly<Record<string, Reverb>> = {
	light: { name: 'light', wet: 0.15, decay_ms: 500, tone_hz: 5000 },
	medium: { name: 'medium', wet: 0.3, decay_ms: 700, tone_hz: 4500 },
	strong: { name: 'strong', wet: 0.5, decay_ms: 800, tone_hz: 4000 },
}
// The stops `r` steps through, in order: none, then each strength.
const REVERB_STOPS: ReadonlyArray<string> = [NO_REVERB, ...Object.keys(CODEC_REVERBS)]

// The strength `environment` names; none where it names no strength.
function reverb_of(environment: NodeJS.ProcessEnv): string {
	const name = environment[REVERB_ENV] ?? ''

	return Object.hasOwn(CODEC_REVERBS, name) ? name : NO_REVERB
}

const picked = { name: reverb_of(process.env) }

// The strength in force.
function reverb(): string {
	return picked.name
}

// The stop after the one in force, back to none after the last.
function step_reverb(): void {
	picked.name =
		REVERB_STOPS[(REVERB_STOPS.indexOf(picked.name) + 1) % REVERB_STOPS.length] ?? NO_REVERB
}

// The letter a stop is shown by in demo mode's footer (`N L M S`).
function letter_of(name: string): string {
	return name.charAt(0).toUpperCase()
}

const run_board_sound_codec_reverb = {
	CODEC_REVERBS,
	NO_REVERB,
	REVERB_ENV,
	REVERB_STOPS,
	REVERB_THEME,
	letter_of,
	reverb,
	reverb_of,
	step_reverb,
}

export { run_board_sound_codec_reverb }
