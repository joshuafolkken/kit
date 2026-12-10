import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'
import { run_board_sound_prime } from './run-board-sound-prime'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_voice, type Bed, type Level, type Sound } from './run-board-sound-voice'
import { run_board_sound_wav } from './run-board-sound-wav'

// A theme's sounds laid out on each event's own time line (joshuafolkken/kit#8917). Each event plays one
// WAV from its start, the parts that overlap mixed into it beforehand, so the board starts one player
// per event and the OS mixes it over the typing trill and any other sound still playing. Loudness rises
// PROGRESS < ROW < NOTICE: a PROGRESS has at most its typed end, a ROW its start, a bed while it types
// and its end, a NOTICE its call, a bed rising to the peak, the peak, a sound on each of the three
// blinks with the bed held between them, and its close.

const { TICK_MS, PEAK_TICKS, NOTICE_END, TRACE_EVERY, TRACE_END } = run_board_theme_host_state
const { add_into, bed_samples, sample_at, sinking, sound_samples } = run_board_sound_voice
const { SAMPLE_RATE, loudest, pcm, silence, silence_of } = run_board_sound_shape

const MS_PER_SECOND = 1000
const PEAK_MS = PEAK_TICKS * TICK_MS
const BLINK_EVERY_MS = TRACE_EVERY * TICK_MS
const BLINKS = 3
const FIRST_BLINK_LAG_MS = 500
// The host's close, this long after the peak: as the trace ends.
const CLOSE_AFTER_MS = TRACE_END * TICK_MS
// The host's NOTICE on screen past its peak: its effect holds while `cooled` is under NOTICE_END, 0 on
// the peak's last typing tick, so one tick fewer than the tail.
const AFTER_PEAK_MS = (NOTICE_END - 1) * TICK_MS
// A theme with its own after-peak holds its bed until this long before its NOTICE ends — the last
// lines shown still — and its close ends as the NOTICE does.
const OWN_HOLD_LEAD_MS = 2000
// Each track's WAV once rendered, by its name and key: a track renders once a run.
const RENDERED = new Map<string, string | undefined>()
// The bed between the blinks, as a share of the bed rising to the peak; the opening's bed likewise.
const HELD_GAIN = 0.6
const OPENING_GAIN = 0.5
// No track is louder than this share of full scale.
const TRACK_LIMIT = 0.3

type PartName = 'opening' | 'ending'

// A theme's palette: its sounds and beds, all as data (`run-board-sound-voice.ts`).
interface Palette {
	name: string
	notice: {
		call: Sound
		bed: Bed
		peak: Sound
		blink?: Sound
		close: Sound
		// The theme's own NOTICE peak (`ThemeModule.peak_ticks`), where not the host's.
		peak_ticks?: number
		// A theme whose NOTICE plays on past the blinks: its length and its track from the peak.
		ms?: number
		after_peak?: () => Samples
		// The bed rising to the peak where it is not `bed`; `bed` stays the held one after the peak, the
		// opening's and the ending's (joshuafolkken/kit#9137).
		build?: Bed
		// One-shot sounds the NOTICE plays on its way, each from its time since the start; a cue past
		// the NOTICE's end is left out.
		cues?: ReadonlyArray<Cue>
	}
	row: {
		start: Sound
		during: Bed
		end: Sound
		// One-shot sounds on the beats a ROW of `letters` shows as it types, each from its time since
		// the start; a beat past the typing is left out.
		beats?: (letters: number, text: string) => ReadonlyArray<Cue>
		// What of the row's own words the beats are laid out by, as the track's key beside its
		// letters; left out where they follow the letters alone.
		words_key?: (text: string) => string
		// The end sound starts once the letters have finished and the start sound has played out, and
		// rings this long past that, in place of ending with the letters (`row_end`).
		ring_ms?: number
		// Row texts whose beats between them place every sound the beats can (`run-board-sound-prime.ts`);
		// left out where the beats follow the letters alone.
		texts?: ReadonlyArray<string>
	}
	progress_end?: Sound
	// One-shot sounds a PROGRESS of `letters` plays on its way, each from its time since the start;
	// with `progress_ring_ms` the typed end starts as the letters finish and the track runs that long
	// past them, in place of ending with them.
	progress_cues?: (letters: number) => ReadonlyArray<Cue>
	progress_ring_ms?: number
	// True where a PROGRESS's cues are its whole sound: the typing trill stays off while its text types
	// (`run-board-theme-demo-sound.ts`).
	progress_untrilled?: boolean
	appear: Sound
	vanish: Sound
	// One-shot sounds the OPENING plays on its way, each from its time since the start
	// (joshuafolkken/kit#9087); a cue past the opening's end is left out.
	opening_cues?: ReadonlyArray<Cue>
	// The ENDING's, the same way.
	ending_cues?: ReadonlyArray<Cue>
	// The OPENING's and the ENDING's bed where it is not the NOTICE's.
	part_bed?: Bed
	// The name of the ENDING the run picked where the theme has more than one
	// (`JOSH_BOARD_CODEC_ENDING`), so each ENDING is a WAV of its own.
	ending_variant?: string
	// Every one-shot sound the palette plays, each alone at the level it plays at, by the name the sound
	// demo lists it by (`run-board-theme-sound-demo.ts`); left out where a theme has no sound demo.
	sounds?: ReadonlyMap<string, () => Sound>
}

// A one-shot sound at its time on an event's or a part's time line.
interface Cue {
	at_ms: number
	sound: Sound
}

// A timed part of a track: its samples from `at_ms`, at its level (`Level`: scaled from their loudest
// `top` to `peak`, then at `gain`) — scaled as they are added, never as a copy (joshuafolkken/kit#9402).
interface Placed extends Level {
	at_ms: number
	// Read only: a placed sound's samples may be the ones its sound keeps (`sound_samples`).
	samples: Samples
}

// The WAV each event and part plays from its start.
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

// `samples` with their loudest at `peak`, as a copy: for a theme's own materials; a track's parts are
// scaled as they are laid (`Placed`).
function scaled(samples: Samples, peak: number): Samples {
	const top = loudest(samples)

	return top === 0 ? samples : samples.map((value) => (value * peak) / top)
}

// `samples` at `gain` with their loudest at `peak`; silent samples are laid as they are.
function at_level(at_ms: number, samples: Samples, peak: number, gain = 1): Placed {
	const top = loudest(samples)

	return top === 0 ? { at_ms, samples, gain, peak: 1, top: 1 } : { at_ms, samples, gain, peak, top }
}

// A sound at its own peak, so parts mixed keep their loudness to one another.
function placed(sound: Sound, at_ms: number): Placed {
	return at_level(at_ms, sound_samples(sound), sound.peak)
}

function bed_part(bed: Bed, at_ms: number, ms: number, gain = 1): Placed {
	return at_level(at_ms, bed_samples(bed, ms), bed.peak, gain)
}

function ms_of(samples: Samples): number {
	return (samples.length * MS_PER_SECOND) / SAMPLE_RATE
}

// The parts added into `out` in turn, each cut at its end.
function laid_into(out: Samples, parts: ReadonlyArray<Placed>): Samples {
	for (const part of parts) add_into(out, part.samples, sample_at(part.at_ms), part)

	return out
}

// The parts laid into one track, long enough for the last of them to finish.
function laid(parts: ReadonlyArray<Placed>, ms: number): Samples {
	const end_ms = Math.max(ms, ...parts.map((part) => part.at_ms + ms_of(part.samples)))

	return laid_into(silence(end_ms), parts)
}

// The parts laid into a track no longer than its event shows on screen (`ms`): what runs past is cut
// as it is added, so no longer track is made.
function fitted(parts: ReadonlyArray<Placed>, ms: number): Samples {
	return laid_into(silence_of(sample_at(ms)), parts)
}

// A sound placed to end at `end_ms`, from the track's start at the soonest.
function ending_at(sound: Sound, end_ms: number): Placed {
	const part = placed(sound, 0)

	return { ...part, at_ms: Math.max(0, end_ms - ms_of(part.samples)) }
}

// The NOTICE's peak, ms from its start: the theme's own (`peak_ticks`) or the host's.
function peak_ms_of(notice: Palette['notice']): number {
	return notice.peak_ticks === undefined ? PEAK_MS : notice.peak_ticks * TICK_MS
}

function blinks_of(blink: Sound | undefined, peak_ms: number): Array<Placed> {
	if (blink === undefined) return []

	// The first blink starts with the peak, so its sound waits for the peak's to die away.
	return Array.from({ length: BLINKS }, (_, index) => {
		const lag = index === 0 ? FIRST_BLINK_LAG_MS : 0

		return placed(blink, peak_ms + BLINK_EVERY_MS * index + lag)
	})
}

// The held bed's end and the close of a NOTICE `ms` long: the host's close at the trace's end; a theme
// with its own after-peak holds its bed to just before its longer NOTICE ends and closes as it ends.
function closing_of(notice: Palette['notice'], ms: number): { held_to: number; close: Placed } {
	const close_at = peak_ms_of(notice) + CLOSE_AFTER_MS

	if (notice.ms === undefined) return { held_to: close_at, close: placed(notice.close, close_at) }

	return { held_to: ms - OWN_HOLD_LEAD_MS, close: ending_at(notice.close, ms) }
}

// The cues that start within `ms`, each placed at its time.
function cues_within(cues: ReadonlyArray<Cue> | undefined, ms: number): Array<Placed> {
	const due = (cues ?? []).filter(({ at_ms }) => at_ms < ms)

	return due.map(({ at_ms, sound }) => placed(sound, at_ms))
}

// A NOTICE's track, no longer than it shows: call, rising bed, peak, blinks over the held bed, close; a
// theme with its own after-peak lays that from the peak, and its cues sound on the way.
function notice_track(palette: Palette): Samples {
	const { notice } = palette
	const peak_ms = peak_ms_of(notice)
	const ms = notice.ms ?? peak_ms + AFTER_PEAK_MS
	const { held_to, close } = closing_of(notice, ms)
	const held = { ...notice.bed, from_gain: 1 }
	const after = notice.after_peak?.() ?? silence_of(0)

	return fitted(
		[
			placed(notice.call, 0),
			bed_part(notice.build ?? notice.bed, 0, peak_ms),
			bed_part(held, peak_ms, held_to - peak_ms, HELD_GAIN),
			placed(notice.peak, peak_ms),
			...blinks_of(notice.blink, peak_ms),
			{ at_ms: peak_ms, samples: after, gain: 1, peak: 1, top: 1 },
			close,
			...cues_within(notice.cues, ms),
		],
		ms,
	)
}

function letters_ms(letters: number): number {
	return Math.max(1, letters) * TICK_MS
}

// A ROW's end and its track's length: the end ending as the letters finish, the track as long as they
// — or, for a row that rings, the end starting once the letters have finished and the start has played
// out, whichever is later, so it never sounds under the start nor the track cuts the start, and the
// track ringing on that long past it.
function row_end(
	row: Palette['row'],
	start: Placed,
	typing_ms: number,
): { end: Placed; ms: number } {
	const { ring_ms } = row

	if (ring_ms === undefined) return { end: ending_at(row.end, typing_ms), ms: typing_ms }
	const end_ms = Math.max(typing_ms, start.at_ms + ms_of(start.samples))

	return { end: placed(row.end, end_ms), ms: end_ms + ring_ms }
}

// A ROW's track over the letters typing: its start, its bed, its beats, and its end (`row_end`).
function row_track(palette: Palette, letters: number, text: string): Samples {
	const { row } = palette
	const typing_ms = letters_ms(letters)
	const start = placed(row.start, 0)
	const { end, ms } = row_end(row, start, typing_ms)
	const beats = cues_within(row.beats?.(letters, text), typing_ms)

	return fitted([start, bed_part(row.during, 0, typing_ms), ...beats, end], ms)
}

// A PROGRESS's track over the letters typing, as long as they: its typed end ending as they finish —
// or, for one that rings, starting as they finish and ringing on — and its cues on the way.
function progress_track(palette: Palette, end: Sound, letters: number): Samples {
	const typing_ms = letters_ms(letters)
	const ring_ms = palette.progress_ring_ms
	const last = ring_ms === undefined ? ending_at(end, typing_ms) : placed(end, typing_ms)
	const ms = typing_ms + (ring_ms ?? 0)

	return fitted([...cues_within(palette.progress_cues?.(letters), ms), last], ms)
}

// A part's track, as long as the part: the opening's quiet bed, its cues, then the board appearing; the
// ending's sinking bed, its cues, then the board gone, each ending with the part.
function part_bed_of(palette: Palette, is_opening: boolean): Bed {
	const own = palette.part_bed ?? palette.notice.bed

	return is_opening ? own : sinking(own)
}

function part_track(palette: Palette, name: PartName, ms: number): Samples {
	const is_opening = name === 'opening'
	const bed = part_bed_of(palette, is_opening)
	const last = is_opening ? palette.appear : palette.vanish
	const cues = cues_within(is_opening ? palette.opening_cues : palette.ending_cues, ms)

	return fitted(
		[bed_part(bed, 0, ms, is_opening ? OPENING_GAIN : HELD_GAIN), ...cues, ending_at(last, ms)],
		ms,
	)
}

// A part's track key: its length, and for an ENDING the variant the run picked where it has one
// (`Palette.ending_variant`), so each is a WAV of its own.
function part_key(palette: Palette, name: PartName, ms: number): string {
	const ending = name === 'ending' ? palette.ending_variant : undefined

	return ending === undefined ? String(ms) : `${String(ms)}-${ending}`
}

// A track at its own loudness: `pcm` scales to the loudest sample, so it is given that loudest, held
// under `TRACK_LIMIT`. A silent track has no samples.
function track_pcm(render: () => Samples): Int16Array {
	const samples = render()
	const top = loudest(samples)

	return top === 0 ? new Int16Array() : pcm(samples, Math.min(top, TRACK_LIMIT), top)
}

// A track's WAV, named by its name and key before it is rendered, so a file already written is
// reused unrendered (`run-board-sound-wav.ts`); a silent track writes none.
function rendered_wav(name: string, key: string, render: () => Samples): string | undefined {
	return run_board_sound_wav.resolved_samples({
		name,
		key,
		sample_rate: SAMPLE_RATE,
		render: () => track_pcm(render),
	})
}

// Whether track `id` is resolved already: silent, or its WAV still to be played again.
function is_resolved(id: string): boolean {
	const file = RENDERED.get(id)

	return file === undefined ? RENDERED.has(id) : run_board_sound_wav.is_reusable(file)
}

// A track's WAV, resolved on its first call, and again only where its WAV is gone since
// (`run-board-sound-wav.ts` → `is_reusable`); a probe (`would_render`) reads what was kept and keeps
// nothing, as it renders nothing.
function track_wav(name: string, key: string, render: () => Samples): string | undefined {
	const id = `${name}\0${key}`

	if (is_resolved(id)) return RENDERED.get(id)
	const failures = run_board_sound_wav.failure_count()
	const file = rendered_wav(name, key, render)
	// A failed render or write is resolved again next time, never kept as a silent track.
	const is_failed = run_board_sound_wav.failure_count() > failures

	if (!is_failed && !run_board_sound_wav.is_holding()) RENDERED.set(id, file)

	return file
}

function part_wav(palette: Palette, part: PartName, ms: number): string | undefined {
	return track_wav(`${palette.name}-${part}`, part_key(palette, part, ms), () =>
		part_track(palette, part, ms),
	)
}

function progress_wav(palette: Palette, letters: number): string | undefined {
	const end = palette.progress_end

	if (end === undefined) return undefined

	return track_wav(`${palette.name}-progress`, String(letters), () =>
		progress_track(palette, end, letters),
	)
}

// A ROW's or a PROGRESS's track key: its letters, and for a ROW what of its words its beats are laid
// out by.
function key_of(palette: Palette, kind: 'row' | 'progress', letters: number, text: string): string {
	const words = kind === 'row' ? palette.row.words_key?.(text) : undefined

	return words === undefined ? String(letters) : `${String(letters)}-${words}`
}

// A ROW's WAV, by its key.
function row_wav(palette: Palette, letters: number, text: string): string | undefined {
	const key = key_of(palette, 'row', letters, text)

	return track_wav(`${palette.name}-row`, key, () => row_track(palette, letters, text))
}

// The board appearing; none for a sound of no layers, which is silent without a render — a silent
// rendering writes nothing, so it would be rendered again on every full store's sweep.
function appear_wav(palette: Palette): string | undefined {
	const { appear, name } = palette

	if (appear.layers.length === 0) return undefined

	return track_wav(`${name}-appear`, '', () => laid([placed(appear, 0)], 0))
}

// One of the palette's sounds alone, its WAV by the palette's name and its own.
function sound_wav(palette: Palette, name: string): string | undefined {
	const sound = palette.sounds?.get(name)

	if (sound === undefined) return undefined

	return track_wav(`${palette.name}-sound`, name, () => laid([placed(sound(), 0)], 0))
}

// A theme's score: its ROW's, PROGRESS's and parts' tracks the palette of the sound variant in force
// where `variants` has it (`run-board-sound-codec-variant.ts`), each a WAV of its own by that palette's
// name, else `palette`'s. Its NOTICE, the board appearing and the primed samples stay `palette`'s: they
// are made ready with the theme's first showing (`run-board-sound-prepare.ts` → `first_showing`),
// before any variant is stepped to, and a NOTICE never waits for its sound.
function score_of(palette: Palette, variants: Readonly<Record<string, Palette>> = {}): Score {
	const { name } = palette

	function picked(): Palette {
		return variants[run_board_sound_codec_variant.variant()] ?? palette
	}

	return {
		notice: () => track_wav(`${name}-notice`, '', () => notice_track(palette)),
		row: (letters, text = '') => row_wav(picked(), letters, text),
		progress: (letters) => progress_wav(picked(), letters),
		key: (kind, letters, text) => key_of(picked(), kind, letters, text),
		is_progress_trilled: palette.progress_untrilled !== true,
		part: (part, ms) => part_wav(picked(), part, ms),
		appear: () => appear_wav(palette),
		sound: (sound_name) => sound_wav(picked(), sound_name),
		prime: () => {
			run_board_sound_prime.prime(palette)
		},
	}
}

const run_board_sound_score = { PEAK_MS, laid, loudest, scaled, score_of }

export { run_board_sound_score }
export type { Cue, Palette, Placed, Score }
