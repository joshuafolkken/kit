import type { BoardDisplay } from '#scripts/run/board/run-board-display'
import type { ThroughputRow } from '#scripts/run/board/run-board-throughput'
import { run_board_wire_fields, type SentDisplay, type SentHeader } from './run-board-wire-fields'
import { run_board_wire_keyed, type Keyed, type WireLists } from './run-board-wire-keyed'
import {
	run_board_wire_maps,
	type PlainOf,
	type WireActivity,
	type WireBands,
} from './run-board-wire-maps'
import { run_board_wire_rows } from './run-board-wire-rows'

// joshuafolkken/kit#9182: a frame (`BoardDisplay`) as it crosses the wire (`run-board-wire.ts`), laid
// flat at the snapshot's top, one name for each thing a person would name: the header's own fields as
// they are (`TOP`), the plan's under `plan` and the lanes' figures under `lanes`, each by its name
// there, the run's `activity`, the layout's lists each by key (`run-board-wire-keyed.ts`), and the
// frame's notes, resume, thanks, pinned issues and throughput rows. `header_in` and `display_in` read
// it back. Every field the allow-list sends (`run-board-wire-fields.ts`) has its one place here.

const { entries_of, layout_of, list_at, lists_of } = run_board_wire_keyed
const { picked } = run_board_wire_fields
const maps = run_board_wire_maps

// The header's fields that stand alone, at the top as they are.
const TOP = [
	'run_name',
	'kit_version',
	'notice',
	'started_ms',
	'ended_ms',
	'operations',
	'progress_interval_ms',
	'quota_hold',
	'seats',
	'is_investigation_on',
	'repo',
	'issue_count',
	'rate_limit',
	'scheduler_provider',
] as const satisfies ReadonlyArray<keyof SentHeader>

// The plan's fields under `plan`, and the lanes' figures under `lanes`: each one's name there, and the
// header's field it is.
const PLAN = {
	fetched_ms: 'plan_fetched_ms',
	saved_ms: 'plan_saved_ms',
	failed_ms: 'plan_failed_ms',
	error: 'plan_error',
	is_loading: 'is_plan_loading',
} as const satisfies Readonly<Record<string, keyof SentHeader>>

const LANES = {
	limit: 'lane_limit',
	occupied: 'occupied_count',
	capacity: 'lane_capacity',
	totals: 'lane_totals',
} as const satisfies Readonly<Record<string, keyof SentHeader>>

// The frame's own lists beside the header's, at the top as they are.
const DISPLAY_TOP = ['notes', 'resume', 'thanks', 'pinned'] as const satisfies ReadonlyArray<
	keyof SentDisplay
>

type Table = Readonly<Record<string, keyof SentHeader>>
type GroupOf<T extends Table> = { [Name in keyof T]: SentHeader[T[Name]] }
type ValueOf<T> = T[keyof T]

// The header's fields placed by hand, each read through its own way.
type OwnPlace = 'activity' | 'usual' | 'found' | 'layout' | 'lane_bands'
type Placed = (typeof TOP)[number] | ValueOf<typeof PLAN> | ValueOf<typeof LANES> | OwnPlace

// A field the allow-list sends that has no place here fails this line until it is given one.
const is_every_field_placed: Exclude<keyof SentHeader, Placed> extends never ? true : never = true

type WirePlan = GroupOf<typeof PLAN> & { is_read: boolean }
type WireLanes = GroupOf<typeof LANES> & { bands: WireBands | undefined }

interface WireFrame
	extends
		Pick<SentHeader, (typeof TOP)[number]>,
		Pick<SentDisplay, (typeof DISPLAY_TOP)[number]>,
		WireLists {
	activity: WireActivity
	usual: PlainOf<SentHeader['usual']>
	found: PlainOf<SentHeader['found']>
	plan: WirePlan
	lanes: WireLanes
	throughput?: Keyed<ThroughputRow> | undefined
	throughput_order?: ReadonlyArray<string> | undefined
}

// A frame read back: its header but the parts that do not cross in the frame.
type FrameDisplay = Omit<SentDisplay, 'header'> & { header: SentHeader }

// What hides a path's account name (`home-tilde.ts`), handed in where the projection runs.
type Mask = (text: string) => string

const NO_LAYOUT = { active: [], queued: [], people: [], unreached: [] }

function grouped<T extends Table>(header: SentHeader, table: T): GroupOf<T> {
	return Object.fromEntries(
		Object.entries(table).map(([name, field]) => [name, header[field]]),
	) as GroupOf<T>
}

function ungrouped<T extends Table>(group: GroupOf<T>, table: T): Pick<SentHeader, ValueOf<T>> {
	return Object.fromEntries(
		Object.entries(table).map(([name, field]) => [field, group[name]]),
	) as Pick<SentHeader, ValueOf<T>>
}

function masked(text: string | undefined, mask: Mask): string | undefined {
	return text === undefined ? undefined : mask(text)
}

function plan_out(display: BoardDisplay, mask: Mask): WirePlan {
	const { header } = display

	return {
		...grouped(header, PLAN),
		error: masked(header.plan_error, mask),
		is_read: display.is_planned,
	}
}

function throughput_out(display: BoardDisplay): Partial<WireFrame> {
	return Object.fromEntries(entries_of('throughput', display.throughput, (row) => row.label))
}

// The frame laid flat, its plan error masked as the board masks a path.
function frame_of(display: BoardDisplay, mask: Mask): WireFrame {
	const { header } = display

	return {
		...picked(header, TOP),
		activity: maps.activity_out(header.activity),
		usual: maps.usual_out(header.usual),
		found: maps.found_out(header.found),
		plan: plan_out(display, mask),
		lanes: { ...grouped(header, LANES), bands: maps.bands_out(header.lane_bands) },
		...lists_of(run_board_wire_rows.trimmed(header.layout)),
		...picked(display, DISPLAY_TOP),
		...throughput_out(display),
	}
}

function header_in(frame: WireFrame): SentHeader {
	const { plan, lanes } = frame

	return {
		...picked(frame, TOP),
		...ungrouped(plan, PLAN),
		...ungrouped(lanes, LANES),
		lane_bands: maps.bands_in(lanes.bands),
		activity: maps.activity_in(frame.activity),
		usual: maps.usual_in(frame.usual),
		found: maps.found_in(frame.found),
		layout: run_board_wire_rows.restored(layout_of(frame) ?? NO_LAYOUT),
	}
}

// The frame the flat fields were laid from, but the parts that cross apart from it.
function display_in(frame: WireFrame): FrameDisplay {
	return {
		...picked(frame, DISPLAY_TOP),
		header: header_in(frame),
		throughput: list_at(frame.throughput, frame.throughput_order),
		is_planned: frame.plan.is_read,
	}
}

const run_board_wire_frame = { display_in, frame_of, is_every_field_placed }

export { run_board_wire_frame }
export type { FrameDisplay, Mask, WireFrame }
