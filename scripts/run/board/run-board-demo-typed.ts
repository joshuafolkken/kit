import { run_board_labels } from './run-board-labels'
import type { NowLine } from './run-board-now'
import { run_board_row_key } from './run-board-row-key'
import type { ThemeTimeline, TimelineMessage } from './run-board-theme-host-types'
import type { ThemeRun } from './run-board-theme-run'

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

// The first message of each of demo mode's channels, as data the board's worker can be handed.
type DemoSamples = Partial<Record<keyof Omit<ThemeTimeline, 'level'>, TimelineMessage | undefined>>

// What demo mode's timeline shows on the board in no theme; none in a theme, whose layer draws its own,
// and none out of demo mode.
function samples_of(run: ThemeRun): DemoSamples | undefined {
	const timeline = run.demo?.timeline

	if (timeline === undefined || run.value !== '') return undefined

	return { notice: timeline.notice[0], progress: timeline.progress[0], row: timeline.row[0] }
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

// `lines` with the line keyed in `section` rekeyed for `message`, its words `words` where given.
function placed(
	lines: Array<string>,
	section: string,
	message: TimelineMessage | undefined,
	words?: string,
): void {
	const index = last_in(lines, section)
	const line = lines[index]

	if (message === undefined || line === undefined) return
	const key = run_board_row_key.split_key(line).key ?? ''

	lines[index] = run_board_row_key.rekeyed_as(line, marked(key, message.start), words)
}

// The frame's lines with demo mode's samples where the board draws their kinds.
function shown(lines: ReadonlyArray<string>, samples: DemoSamples | undefined): Array<string> {
	const out = [...lines]

	if (samples === undefined) return out
	placed(out, 'notice', samples.notice, samples.notice?.text)
	placed(out, 'now', samples.progress, samples.progress?.text)
	placed(out, 'lanes', samples.row)

	return out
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

const run_board_demo_typed = { now_of, samples_of, shown, with_shown }

export { run_board_demo_typed }
export type { DemoSamples }
