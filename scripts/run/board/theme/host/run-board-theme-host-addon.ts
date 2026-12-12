import type { PartName } from './run-board-theme-host-types'

// The theme definitions' contract: the row kit draws and sounds a theme by, and an add-on's names. It
// imports only the theme host's types. The add-on itself, data and a factory, is the add-on API's
// (`addon/run-board-theme-addon-api.ts` → `ThemeAddon`).

// joshuafolkken/kit#8917: the WAVs a themed board plays once as a NOTICE, a ROW, a PROGRESS or a part
// starts, each laid out on that event's own time line (`run-board-sound-score.ts`).
interface Score {
	notice: () => string | undefined
	// `text`: the row's own plain words, for a palette whose beats are laid out by them.
	row: (letters: number, text?: string) => string | undefined
	progress: (letters: number) => string | undefined
	// What tells a ROW's or a PROGRESS's tracks apart: one track, and one preparer's ask, per key.
	key: (kind: 'row' | 'progress', letters: number, text: string) => string
	// Whether the typing trill sounds while a PROGRESS types (`Palette.progress_untrilled`).
	is_progress_trilled: boolean
	part: (name: PartName, ms: number) => string | undefined
	// The opening's last sound alone — the board appearing — closing an opening a key skipped.
	appear: () => string | undefined
	// One sound of `Palette.sounds` alone, by its name; none for a name the palette lacks.
	sound: (name: string) => string | undefined
	// The sounds a ROW or a PROGRESS places whatever its length, kept in memory: read from the sound
	// store, else synthesized and written there (`run-board-sound-prime.ts`).
	prime: () => void
}

// joshuafolkken/kit#8441: lines typed before the theme's line, each held for `hold_ms`, then followed by
// `gap_ms` — the opening's sound counts their letters (`run-board-theme-sound.ts`).
interface IntroLeads {
	lines: ReadonlyArray<string>
	hold_ms: number
	gap_ms: number
}

// The opening's line and the pause after each letter its sound is timed by.
interface IntroDefinition {
	line: string
	letter_ms: number
	// How long into the opening its line starts typing; from the start where none.
	from_ms?: number
	leads?: IntroLeads
}

// joshuafolkken/kit#8349: what each theme carries, one row per theme (`run-board-theme-defs.ts`).
interface ThemeDefinition {
	// The board's name the header and the no-run line draw in place of `josh-board`.
	name: string
	// The opening's sound: its line's letters, at `letter_ms` each (joshuafolkken/kit#8365).
	intro: IntroDefinition
	// The WAV a live board loops while letters type at `letter_ms`, `undefined` when it cannot be
	// written (joshuafolkken/kit#8365).
	typing: (letter_ms: number) => string | undefined
	// joshuafolkken/kit#8697: the WAV a live board plays once a line types through, `undefined` when it
	// has none or cannot be written.
	typed_end: () => string | undefined
	// The WAVs it plays once as an event or a part starts.
	score: Score
}

// A theme add-on's names: its value (the board's name after `josh-`) and the aliases `--theme` also
// reads as it. Kept apart so the names table (`run-board-theme-names.ts`) reads them without loading the
// theme's data, host or sound.
interface ThemeAddonNames<Value extends string = string> {
	value: Value
	aliases: ReadonlyArray<string>
}

export type { IntroDefinition, IntroLeads, Score, ThemeAddonNames, ThemeDefinition }
