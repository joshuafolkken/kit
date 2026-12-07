import type { RunActivity } from '#scripts/run/board/run-board-activity'
import type { DisplayHeader } from '#scripts/run/board/run-board-display'
import type { BoardUsage } from '#scripts/run/board/run-board-header'
import type { Band, LaneBands } from '#scripts/run/board/run-board-lane-finish'
import type { Phase } from '#scripts/run/board/run-board-phase'

// joshuafolkken/kit#9182: the `Map`s a round carries, as they cross the wire (`run-board-wire.ts`) —
// plain JSON objects by the map's keys, read back into the `Map` each field is known to hold. Every
// `Map` the projection holds is one of these: an issue's lane event and checks (`activity`), each
// lane's usage (`usages.lanes`), each phase's usual time (`usual`), each issue's findings (`found`),
// and the lanes' totals by band and each issue's band (`lanes.bands`). A key an issue's number is
// read back as a number. No `Set` crosses.

type Plain<V> = Readonly<Record<string, V>>
type MapValue<M> = M extends ReadonlyMap<unknown, infer V> ? V : never
// A map's plain form, absent where the map is.
type PlainOf<M> = Plain<MapValue<NonNullable<M>>> | Extract<M, undefined>

type WireActivity = Omit<RunActivity, 'lane_events' | 'pr_checks'> & {
	lane_events?: PlainOf<RunActivity['lane_events']>
	pr_checks?: PlainOf<RunActivity['pr_checks']>
}

type WireUsages = Omit<BoardUsage, 'lanes'> & { lanes: PlainOf<BoardUsage['lanes']> }

interface WireBands {
	totals: PlainOf<LaneBands['totals']>
	of_issue: PlainOf<LaneBands['of_issue']>
}

function plain_of<V>(map: ReadonlyMap<number | string, V>): Plain<V> {
	return Object.fromEntries(map)
}

function numbered<V>(plain: Plain<V>): ReadonlyMap<number, V> {
	return new Map(Object.entries(plain).map(([key, value]) => [Number(key), value]))
}

function named<K extends string, V>(plain: Plain<V>): ReadonlyMap<K, V> {
	return new Map(Object.entries(plain) as Array<[K, V]>)
}

function maybe<From, To>(value: From | undefined, way: (value: From) => To): To | undefined {
	return value === undefined ? undefined : way(value)
}

function activity_out(activity: RunActivity): WireActivity {
	const { lane_events, pr_checks } = activity

	return {
		...activity,
		lane_events: maybe(lane_events, plain_of),
		pr_checks: maybe(pr_checks, plain_of),
	}
}

function activity_in(activity: WireActivity): RunActivity {
	const { lane_events, pr_checks } = activity

	return {
		...activity,
		lane_events: maybe(lane_events, numbered),
		pr_checks: maybe(pr_checks, numbered),
	}
}

function usages_out(usages: BoardUsage | undefined): WireUsages | undefined {
	return maybe(usages, (shown) => ({ ...shown, lanes: plain_of(shown.lanes) }))
}

function usages_in(usages: WireUsages | undefined): BoardUsage | undefined {
	return maybe(usages, (sent) => ({ ...sent, lanes: numbered(sent.lanes) }))
}

function bands_out(bands: LaneBands | undefined): WireBands | undefined {
	return maybe(bands, (shown) => ({
		totals: plain_of(shown.totals),
		of_issue: plain_of(shown.of_issue),
	}))
}

function bands_in(bands: WireBands | undefined): LaneBands | undefined {
	return maybe(bands, (sent) => ({
		totals: named<Band, MapValue<LaneBands['totals']>>(sent.totals),
		of_issue: numbered(sent.of_issue),
	}))
}

function usual_out(usual: DisplayHeader['usual']): PlainOf<DisplayHeader['usual']> {
	return maybe(usual, plain_of)
}

function usual_in(usual: PlainOf<DisplayHeader['usual']>): DisplayHeader['usual'] {
	return maybe(usual, (sent) => named<Phase, number>(sent))
}

function found_out(found: DisplayHeader['found']): PlainOf<DisplayHeader['found']> {
	return maybe(found, plain_of)
}

function found_in(found: PlainOf<DisplayHeader['found']>): DisplayHeader['found'] {
	return maybe(found, numbered)
}

const run_board_wire_maps = {
	activity_in,
	activity_out,
	bands_in,
	bands_out,
	found_in,
	found_out,
	usages_in,
	usages_out,
	usual_in,
	usual_out,
}

export { run_board_wire_maps }
export type { Plain, PlainOf, WireActivity, WireBands, WireUsages }
