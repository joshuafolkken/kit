// What a board asks its sound preparer for (`run-board-sound-prepare-book.ts`), each answered on its
// own: a theme's first-showing sounds, one of its parts at a length the screen sets, or the sound of one
// ROW or PROGRESS by its letters. Each ask is known by its id: the same sound asked twice is one ask, so
// a burst of events of one letter count shares it, and a theme's answer never answers a part or a sound
// it did not produce. Nothing of Node's, so a browser's board reads it too.

import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'

// A part of a theme whose length the screen sets (`run-board-sound-score.ts`).
type PartAsk = readonly [name: 'opening' | 'ending', ms: number]

// The sound of a ROW or a PROGRESS: its letters, its plain words, and the key its track is stored by
// (`Score.key`) — the letters, and for a theme whose beats follow the words, what of them they follow.
interface SoundAsk {
	kind: 'row' | 'progress'
	letters: number
	text: string
	key: string
}

// `typing`: the theme's typing loop at a letter pace its events type at (F53, the module's
// `letter_ms`), asked ahead as a showing begins.
interface Ask {
	id: string
	theme: string
	part?: PartAsk | undefined
	sound?: SoundAsk | undefined
	typing?: number | undefined
	// One of the palette's sounds alone, by its name (`Score.sound`, the sound demo's).
	named?: string | undefined
	// The ask's variant, by name: the one in force as it was asked
	// (`run-board-sound-codec-variant.ts`).
	variant?: string | undefined
}

// An ask of `theme` known by `id`: in the sound variant in force, so the preparer renders the variant
// the board plays; its id names the variant where it is not the first.
function in_variant(theme: string, id: string, single: Omit<Ask, 'id' | 'theme'> = {}): Ask {
	const variant = run_board_sound_codec_variant.variant()
	const named = variant === run_board_sound_codec_variant.FIRST_VARIANT ? '' : `:${variant}`

	return { id: `${id}${named}`, theme, ...single, variant }
}

// A theme's first-showing sounds, in the sound variant in force: each variant's are its own
// (`run-board-sound-showing.ts` → `showing_key`).
function theme_ask(theme: string): Ask {
	return in_variant(theme, theme)
}

// A single sound's ask, `id` its own.
function single_ask(theme: string, id: string, single: Omit<Ask, 'id' | 'theme'>): Ask {
	return in_variant(theme, `${theme}:${id}`, single)
}

function part_ask(theme: string, part: PartAsk): Ask {
	return single_ask(theme, part.join(':'), { part })
}

function sound_ask(theme: string, sound: SoundAsk): Ask {
	return single_ask(theme, `${sound.kind}:${sound.key}`, { sound })
}

function typing_ask(theme: string, letter_ms: number): Ask {
	return single_ask(theme, `typing:${String(letter_ms)}`, { typing: letter_ms })
}

function named_ask(theme: string, name: string): Ask {
	return single_ask(theme, `named:${name}`, { named: name })
}

// Whether an ask is a single sound — a part's, an event's, a typing loop's or a named one's — rather
// than a theme.
function is_single(ask: Pick<Ask, 'part' | 'sound' | 'typing' | 'named'>): boolean {
	return [ask.part, ask.sound, ask.typing, ask.named].some((each) => each !== undefined)
}

// A letter pace: a whole number of ms above none.
function is_pace(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function is_part(value: unknown): value is PartAsk {
	if (!Array.isArray(value)) return false
	const items: ReadonlyArray<unknown> = value
	const [name, ms] = items

	return (name === 'opening' || name === 'ending') && typeof ms === 'number'
}

const SOUND_FIELDS: Readonly<Record<'letters' | 'text' | 'key', string>> = {
	letters: 'number',
	text: 'string',
	key: 'string',
}

function is_sound(value: unknown): value is SoundAsk {
	if (typeof value !== 'object' || value === null) return false
	const fields = value as Partial<Record<keyof SoundAsk, unknown>>
	const is_typed = Object.entries(SOUND_FIELDS).every(
		([field, type]) => typeof fields[field as keyof typeof SOUND_FIELDS] === type,
	)

	return is_typed && (fields.kind === 'row' || fields.kind === 'progress')
}

type Fields = Partial<Record<'part' | 'sound' | 'typing' | 'variant' | 'named', unknown>>

// The variant and the sound's name a message carries, each kept only where a string.
function names_in({ variant, named }: Fields): Pick<Ask, 'variant' | 'named'> {
	return {
		...(typeof variant === 'string' && { variant }),
		...(typeof named === 'string' && { named }),
	}
}

// The part, its variant, sound, typing pace or sound's name a message carries, each kept only where
// well formed.
function singles_in(fields: Fields): Omit<Ask, 'id' | 'theme'> {
	const { part, sound, typing } = fields

	return {
		...(is_part(part) && { part }),
		...(is_sound(sound) && { sound }),
		...(is_pace(typing) && { typing }),
		...names_in(fields),
	}
}

// An ask a message carries, its part, sound or typing pace kept only where well formed; none for
// another message.
function ask_in(value: object): Ask | undefined {
	const { id, theme, ...rest } = value as Partial<Record<keyof Ask, unknown>>

	if (typeof id !== 'string' || typeof theme !== 'string') return undefined

	return { id, theme, ...singles_in(rest) }
}

const run_board_sound_prepare_ask = {
	ask_in,
	is_single,
	named_ask,
	part_ask,
	sound_ask,
	theme_ask,
	typing_ask,
}

export { run_board_sound_prepare_ask, type Ask, type PartAsk, type SoundAsk }
