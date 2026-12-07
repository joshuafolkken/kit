import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_synth, type Note } from './run-board-sound-synth'
import { run_board_sound_wav, type SampledSound } from './run-board-sound-wav'
import type { run_board_theme_defs, Theme } from './run-board-theme-defs'

// Every theme's sounds hash exactly as the code before the cache and speed work rendered them
// (`run-board-sound-score.golden.json`, recorded from that code): no change to caching, naming,
// memoizing or speeding up a render may move a single byte. Rendered in memory — the cache's resolvers
// swapped for ones that render and hash — so nothing is written or played.

type Golden = Record<string, Record<string, string>>
type Row = (typeof run_board_theme_defs.THEME_DEFS)[Theme]

const GOLDEN = JSON.parse(
	readFileSync(new URL('run-board-sound-score.golden.json', import.meta.url), 'utf8'),
) as Golden
const HASH_CHARS = 16
const SILENT = 'silent'
const ROW_TEXT = 'scan: door handle, blood'
const CLUE_TEXT = 'one | two | three | four'
// Every theme's sounds rendered in full, flux's measured NOTICE sequence among them, take several seconds.
const RENDER_ALL_MS = 60_000

function hash(samples: Int16Array, sample_rate: number): string {
	const wav = run_board_sound_wav.wav_of(samples, sample_rate)

	return createHash('sha256').update(wav).digest('hex').slice(0, HASH_CHARS)
}

function rendered(sound: SampledSound): string | undefined {
	const samples = sound.render()

	return samples.length === 0 ? undefined : hash(samples, sound.sample_rate)
}

function synthesized(_name: string, notes: ReadonlyArray<Note>): string {
	const { SAMPLE_RATE } = run_board_sound_wav

	return hash(run_board_sound_synth.samples_of(notes, SAMPLE_RATE), SAMPLE_RATE)
}

// Each sound the golden records, as its row renders it now.
function heard(row: Row): Record<string, string> {
	const { score } = row
	const sounds: Record<string, () => string | undefined> = {
		notice: () => score.notice(),
		appear: () => score.appear(),
		typing: () => row.typing(row.intro.letter_ms),
		typed: () => row.typed_end(),
		row3: () => score.row(3, ''),
		row24: () => score.row(24, ROW_TEXT),
		row40: () => score.row(40, CLUE_TEXT),
		progress5: () => score.progress(5),
		progress30: () => score.progress(30),
		opening: () => score.part('opening', 2000),
		ending: () => score.part('ending', 1500),
	}

	return Object.fromEntries(Object.entries(sounds).map(([name, run]) => [name, run() ?? SILENT]))
}

async function themes(): Promise<typeof run_board_theme_defs.THEME_DEFS> {
	vi.resetModules()
	const wav = await import('./run-board-sound-wav')

	vi.spyOn(wav.run_board_sound_wav, 'resolved_samples').mockImplementation(rendered)
	vi.spyOn(wav.run_board_sound_wav, 'cached_wav').mockImplementation(synthesized)

	const { run_board_theme_defs: defs } = await import('./run-board-theme-defs')

	return defs.THEME_DEFS
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('every theme’s sounds byte for byte', () => {
	it(
		'renders each as the recorded golden',
		async () => {
			const defs = await themes()

			for (const theme of Object.keys(GOLDEN) as Array<Theme>) {
				expect([theme, heard(defs[theme])]).toStrictEqual([theme, GOLDEN[theme]])
			}
		},
		RENDER_ALL_MS,
	)

	it(
		'renders each alike after the theme’s materials pass',
		async () => {
			const defs = await themes()

			for (const theme of Object.keys(GOLDEN) as Array<Theme>) {
				defs[theme].score.prime()
				expect([theme, heard(defs[theme])]).toStrictEqual([theme, GOLDEN[theme]])
			}
		},
		RENDER_ALL_MS,
	)
})
