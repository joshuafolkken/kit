import type { Notice } from './run-board-header-notice'
import { run_board_labels } from './run-board-labels'
import type { NowLine } from './run-board-now'
import { run_board_row_key } from './run-board-row-key'
import type { CueName } from './sound/run-board-sound-cues'
import { run_board_theme_host_sample } from './theme/host/run-board-theme-host-sample'
import { run_board_theme_host_state } from './theme/host/run-board-theme-host-state'
import type { ThemeTimeline, TimelineMessage } from './theme/host/run-board-theme-host-types'
import type { ThemeRun } from './theme/run-board-theme-run'

// Demo mode's NOTICE, PROGRESS and ROW on the board in no theme (`w`, `a`, `d`): what demo mode's timeline
// holds — the demo's own sample texts (`run-board-theme-host-sample.ts`) — drawn where the real board
// draws each, so it types in as the real one would (`run-board-layer-typing.ts`): the notice slot says the
// sample notice, the now line the sample progress words, and the last lane row types again, as a themed
// ROW types over it. Each is keyed afresh by the moment its key was pressed, so pressing it again types it
// again. Only where the board types rows — smoothness on — is a line keyed, so with it off nothing here
// draws and the board is as it was.

// Marks a key made here, so a frame counts it known and it types once per press.
const MARK = '#demo'
const { NOW_ICONS, WORDS } = run_board_labels
const { NOTICE_ISSUE } = run_board_theme_host_sample
const { TICK_MS } = run_board_theme_host_state
// The cue the sample notice is, as demo mode's NOTICE key sounds it (`run-board-theme-keys.ts` → `cued`).
const NOTICE_CUE: CueName = 'alert'

// The first message of each of demo mode's channels, and the moment the run's ticks count from, as data
// the board's worker can be handed.
type DemoSamples = Partial<
	Record<keyof Omit<ThemeTimeline, 'level'>, TimelineMessage | undefined>
> & { origin_ms?: number | undefined }

// What demo mode's timeline shows on the board in no theme; none in a theme, whose layer draws its own,
// and none out of demo mode.
function samples_of(run: ThemeRun): DemoSamples | undefined {
	const timeline = run.demo?.timeline

	if (timeline === undefined || run.value !== '') return undefined
	const [notice] = timeline.notice
	const [progress] = timeline.progress
	const [row] = timeline.row

	return { notice, progress, row, origin_ms: run.origin_ms }
}

// The key `key` takes for the message started at `start`.
function marked(key: string, start: number): string {
	return `${key}${MARK}${String(start)}`
}

// The index of the last line keyed in `section`; -1 where none is.
function last_in(lines: ReadonlyArray<string>, section: string): number {
	return lines.findLastIndex(
		(line) => run_board_row_key.section_of(run_board_row_key.split_key(line).key ?? '') === section,
	)
}

// `lines` with the line keyed in `section` keyed afresh for `message`, its words, its width and what
// follows it — the watch panel — as the board drew them.
function placed(lines: Array<string>, section: string, message: TimelineMessage | undefined): void {
	const index = last_in(lines, section)
	const line = lines[index]

	if (line === undefined || message === undefined) return
	const key = run_board_row_key.split_key(line).key ?? ''

	lines[index] = run_board_row_key.rekeyed_as(line, marked(key, message.start))
}

// The frame's lines with each line demo mode's samples are drawn on keyed afresh, so each types once
// per press. The words are the board's own — the sample notice and progress reach the header as data
// (`notice_of`, `now_of`) and are laid out, cut and panelled as a real one.
function shown(lines: ReadonlyArray<string>, samples: DemoSamples | undefined): Array<string> {
	const out = [...lines]

	if (samples === undefined) return out
	placed(out, 'notice', samples.notice)
	placed(out, 'now', samples.progress)
	placed(out, 'lanes', samples.row)

	return out
}

// The sample notice's cause: the sample's issue, and its words after it.
function cause_of(text: string): Notice['cause'] {
	const word = text.slice(text.indexOf(NOTICE_ISSUE) + NOTICE_ISSUE.length).trim()

	return { cue: NOTICE_CUE, issue: Number(NOTICE_ISSUE.slice(1)), word }
}

// The sample notice as the real board's notice (`run-board-header-notice.ts` → `text_of` draws it): an
// alert cue for the sample's issue with the sample's words after it, at the moment the key was pressed.
// None while no NOTICE plays, or where the board types no rows — smoothness off.
function notice_of(samples: DemoSamples | undefined, is_keyed: boolean): Notice | undefined {
	if (!is_keyed || samples?.notice === undefined) return undefined
	const { notice, origin_ms = 0 } = samples

	return {
		cause: cause_of(notice.text),
		is_repeat: false,
		at_ms: origin_ms + notice.start * TICK_MS,
	}
}

// The now line demo mode's PROGRESS draws: its sample words, in the real line's operation icon and
// legend (`run-board-now.ts` → `operation_lines`), new as the key is pressed. None while no PROGRESS
// plays, or where the board types no rows — smoothness off — so that board draws its own as it did.
function now_of(samples: DemoSamples | undefined, is_keyed: boolean): NowLine | undefined {
	const progress = samples?.progress

	if (progress === undefined || !is_keyed) return undefined

	return { icon: NOW_ICONS.operation, legend: WORDS.operation, age_ms: 0, text: progress.text }
}

// `known` with every key made here among `keys`, so a sample types once and not on every redraw.
function with_shown(known: ReadonlySet<string>, keys: ReadonlyArray<string>): Set<string> {
	return new Set([...known, ...keys.filter((key) => key.includes(MARK))])
}

const run_board_demo_typed = { notice_of, now_of, samples_of, shown, with_shown }

export { run_board_demo_typed }
export type { DemoSamples }
