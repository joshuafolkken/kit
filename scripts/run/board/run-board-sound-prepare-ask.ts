// What a board asks its sound preparer for (`run-board-sound-prepare-book.ts`), each answered on its
// own: a theme's first-showing sounds, one of its parts at a length the screen sets, or the sound of one
// ROW or PROGRESS by its letters. Each ask is known by its id: the same sound asked twice is one ask, so
// a burst of events of one letter count shares it, and a theme's answer never answers a part or a sound
// it did not produce. Nothing of Node's, so a browser's board reads it too.

// The longest an effect waits for an asked sound before it starts without it
// (`run-board-sound-wait.ts`): under what a viewer notices between a row arriving and its effect.
const WAIT_CAP_MS = 200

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

interface Ask {
	id: string
	theme: string
	part?: PartAsk | undefined
	sound?: SoundAsk | undefined
}

// A theme's first-showing sounds.
function theme_ask(theme: string): Ask {
	return { id: theme, theme }
}

function part_ask(theme: string, part: PartAsk): Ask {
	return { id: `${theme}:${part.join(':')}`, theme, part }
}

function sound_ask(theme: string, sound: SoundAsk): Ask {
	return { id: `${theme}:${sound.kind}:${sound.key}`, theme, sound }
}

// Whether an ask is a single sound an effect waits on — a part or an event's — rather than a theme.
function is_single(ask: Pick<Ask, 'part' | 'sound'>): boolean {
	return ask.part !== undefined || ask.sound !== undefined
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

// An ask a message carries, its part or sound kept only where well formed; none for another message.
function ask_in(value: object): Ask | undefined {
	const { id, theme, part, sound } = value as Partial<Record<keyof Ask, unknown>>

	if (typeof id !== 'string' || typeof theme !== 'string') return undefined

	return {
		id,
		theme,
		...(is_part(part) && { part }),
		...(is_sound(sound) && { sound }),
	}
}

const run_board_sound_prepare_ask = {
	WAIT_CAP_MS,
	ask_in,
	is_single,
	part_ask,
	sound_ask,
	theme_ask,
}

export { run_board_sound_prepare_ask, type Ask, type PartAsk, type SoundAsk }
