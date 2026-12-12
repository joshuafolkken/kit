// Which codec palette sounds, for the user to compare by ear (`run-board-sound-palettes-codec.ts` →
// `CODEC_VARIANTS`): `1` the confirmed cues, `2` the undecided candidates, `3` the experiments (the
// confirmed cues with each experiment in place of the cue it tries, ADPCM as `1`); a confirmed cue plays
// its adopted sound in all three, `1` changing only on the user's order (2026-12-10). The game over's
// whine (the user's plan, 2026-12-12): `1` the approved chip, `2` the dry chip, `3` the approved chip through
// the SPU's reverb (`run-board-sound-palettes-codec.ts` → `over_whine`). Demo mode's `r` steps the one in force
// (`run-board-demo-switches.ts`), its first set by `JOSH_BOARD_CODEC_SOUND=1|2|3`, `1` where it is
// unset or names no variant. Each variant's tracks are WAVs of their own, named by its palette
// (`run-board-sound-score.ts` → `score_of`), and a preparer's ask carries the one it was asked with
// (`run-board-sound-prepare-ask.ts`), which the preparer puts in force while it resolves the ask
// (`within`), so a thread of its own renders the variant the board plays. `1` keeps the names, the keys
// and the ids it had before.

const VARIANT_ENV = 'JOSH_BOARD_CODEC_SOUND'
// The theme whose palette has the variants (`run-board-sound-palettes-codec.ts` → `CODEC_VARIANTS`).
const VARIANT_THEME = 'codec'
const FIRST_VARIANT = '1'
const SECOND_VARIANT = '2'
const THIRD_VARIANT = '3'
// The stops `r` steps through, in order.
const VARIANT_STOPS: ReadonlyArray<string> = [FIRST_VARIANT, SECOND_VARIANT, THIRD_VARIANT]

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

// `name` put in force where it names a variant (the sound demo's slot); the one in force kept else.
function set_variant(name: string): void {
	if (VARIANT_STOPS.includes(name)) picked.name = name
}

// What `resolve` returns with `name` in force — the one in force kept where `name` is none or names no
// variant — the one before back in force after.
function within<T>(name: string | undefined, resolve: () => T): T {
	const before = picked.name

	picked.name = name !== undefined && VARIANT_STOPS.includes(name) ? name : before

	try {
		return resolve()
	} finally {
		picked.name = before
	}
}

const run_board_sound_codec_variant = {
	FIRST_VARIANT,
	SECOND_VARIANT,
	THIRD_VARIANT,
	VARIANT_ENV,
	VARIANT_STOPS,
	VARIANT_THEME,
	set_variant,
	step_variant,
	variant,
	variant_of,
	within,
}

export { run_board_sound_codec_variant }
