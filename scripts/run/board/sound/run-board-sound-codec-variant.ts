// Which codec OPENING and ENDING sounds play, for the user to compare by ear
// (`run-board-sound-palettes-codec.ts`): `1` the decided mix, `2` the same with the confirm the user
// picked next (`run-board-sound-codec-source-confirm.ts`) and the sounds balanced beside it. Demo
// mode's `r` steps the one in force (`run-board-demo-switches.ts`), its first set by
// `JOSH_BOARD_CODEC_SOUND=1|2`, `1` where it is unset or names no variant. Each variant's tracks are WAVs
// of their own (`run-board-sound-score.ts` → `part_key`), and a preparer's ask carries the one it was
// asked with (`run-board-sound-prepare-ask.ts` → `part_ask`), so a thread of its own renders the variant
// the board plays. `1` keeps the keys and the ids it had before.

const VARIANT_ENV = 'JOSH_BOARD_CODEC_SOUND'
// The theme whose palette has the variants (`run-board-sound-palettes-codec.ts` → `part_variants`).
const VARIANT_THEME = 'codec'
const FIRST_VARIANT = '1'
const SECOND_VARIANT = '2'
// The stops `r` steps through, in order.
const VARIANT_STOPS: ReadonlyArray<string> = [FIRST_VARIANT, SECOND_VARIANT]

// The variant `environment` names; the first where it names none.
function variant_of(environment: NodeJS.ProcessEnv): string {
	const name = environment[VARIANT_ENV] ?? ''

	return VARIANT_STOPS.includes(name) ? name : FIRST_VARIANT
}

const picked = { name: variant_of(process.env) }

// The variant in force.
function variant(): string {
	return picked.name
}

// The stop after the one in force, back to the first after the last.
function step_variant(): void {
	picked.name =
		VARIANT_STOPS[(VARIANT_STOPS.indexOf(picked.name) + 1) % VARIANT_STOPS.length] ?? FIRST_VARIANT
}

const run_board_sound_codec_variant = {
	FIRST_VARIANT,
	SECOND_VARIANT,
	VARIANT_ENV,
	VARIANT_STOPS,
	VARIANT_THEME,
	step_variant,
	variant,
	variant_of,
}

export { run_board_sound_codec_variant }
