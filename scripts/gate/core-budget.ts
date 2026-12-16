import { randomUUID } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import path from 'node:path'
import { PLATFORM_TEMP_ROOT } from '#scripts/josh/platform-temporary'
import { process_identity } from '#scripts/josh/process-identity'
import { process_state } from '#scripts/josh/process-state'
import { stamp_file } from '#scripts/josh/stamp-file'
import { poll } from '#scripts/lib/poll'
import { unit_worker_share } from '#scripts/test/unit-worker-share'
import type { BusySample, LoadEase } from './busy-average'
import { core_admission, type Admission, type LedgerEntry } from './core-admission'
import { core_budget_poll } from './core-budget-poll'
import { core_budget_timing, type TimingConfig } from './core-budget-timing'
import { core_reservation, type Reservation, type ReservationFields } from './core-reservation'
import { core_wait, type BudgetWait } from './core-wait'
import { core_wait_record, type WaitSink } from './core-wait-record'
import { core_weights } from './core-weights'
import { held_mark } from './held-mark'
import { machine_capacity, type MachineReading } from './machine-capacity'

// A machine-wide weighted core budget with admission control.
//
// **Admission rather than a budget sized once at the gate's start.** A budget read once at the start
// has every gate that sees no sibling conclude it is alone and reserve the whole machine, so
// overlapping gates oversubscribe it. Instead a heavy step declares the cores it needs, claims a place
// in a machine-wide ledger, and waits while the ledger is full — so the peak cannot exceed the budget
// by construction, and a place is claimed in claim order rather than seized at start. A step that
// could not fit does not shrink, it defers.
//
// **A solo run is bit-for-bit unchanged, and that is arithmetic rather than a branch.** The gate's
// weights are its `reserved_cores` (the static checks) and its `unit_worker_cap` (the unit suite), and
// `reserved(2 + 2 + 1) + unit_cap(cores - 5)` is exactly `cores` — so a single gate's four claims sum
// to the whole budget and, while the busy cores stay within what the ledger holds, every one is
// admitted the instant it is made, with no poll and no wait. Under
// concurrency the same weights sum past the budget and the ledger is what holds the machine down.
//
// **Liveness is `process_identity`'s, reused rather than re-invented.** A run
// killed outright leaves its marker behind, and a ledger that trusted the file alone would fill forever
// and admit nothing. The pid-and-start-time pair a marker carries is the same identity the unit-run
// marker keeps, swept on read the moment its process is gone.
//
// **The budget is what the machine has free, in cores and in memory.** The
// core count stays the ceiling, but load from outside the ledger is subtracted from it, and a claim
// waits while the memory its tool holds is not free — `machine-capacity.ts` reads both. A claim marks
// its marker admitted once it runs, so the reading's load is split into the ledger's and the rest.

const RESERVED_PREFIX = 'josh-core-reserved-'
const RESERVED_SUFFIX = '.json'
// The head of an unsaturated ledger is always admitted, so the smallest declared budget is one core.
const MIN_BUDGET = 1

// `memory_mb` and `admitted_at` are optional so a marker an older `josh` wrote still reads: it holds no
// declared memory, and it counts as load from outside the ledger until it is gone.
// `command`, `checkout`, `lane`, `lanes_root` and `wait_reason` name a waiting claim on `run:board`
// (`core-wait.ts`). `is_unit` marks a unit suite's claim, which may be admitted narrowed to `granted`
// past the wait cap, or once outside load holding it does not ease (`core_admission.narrowed_weight`).
const { claim_fields, read_reservation, write_reservation } = core_reservation

interface LiveReservation extends LedgerEntry {
	reservation: Reservation
}

interface ReserveOptions {
	// Lane launches must wait for room even alone or beyond the gate's wait cap.
	is_strict_admission?: boolean | undefined
	is_memory_pending?: boolean | undefined
	// A whole test suite besides the unit one, which `is_unit` names: never lifted by `core-priority.ts`.
	is_suite?: boolean | undefined
	checkout?: string | undefined
	budget?: number
	memory_mb?: number | undefined
	// What the claim is for, named on the waiting line and on `run:board`.
	command?: string | undefined
	// A unit suite's claim, whose weight is its worker count.
	is_unit?: boolean | undefined
	report?: (line: string) => void
	read_machine?: () => Promise<MachineReading>
	wait_cap_ms?: number
	ease_window_ms?: number
	poll_interval_ms?: number
	directory?: string
	now?: () => number
	sleep?: (ms: number) => Promise<void>
	// Where a claim that waited records how long, once admitted (`core-wait-record.ts`).
	record_wait?: WaitSink
}

interface Handle {
	target: string
	admission: Admission
}

type StartReader = (pid: number) => string | undefined

interface WaitsOptions {
	directory?: string
	now?: number
	home?: string
	read?: StartReader | undefined
}

function marker_name(key: string): string {
	return `${RESERVED_PREFIX}${key}${RESERVED_SUFFIX}`
}

// **"Cannot tell" counts as live**, the same direction `unit-run-marker.ts` takes: being wrong that
// way costs a reservation a slower admission, while the other way admits past a run that is still there.
function is_running(reservation: Reservation, read: StartReader): boolean {
	const { pid, process_start } = reservation

	return process_identity.is_same_process(pid, process_start, read) !== false
}

// **A dead marker is removed, not merely skipped** — otherwise a reissued pid turns a leaked place into
// a phantom that fills the budget for good. The unlink never throws: a marker this account may not
// remove is left alone, exactly as `unit-run-marker.ts` leaves it.
function sweep_marker(source: string): void {
	try {
		stamp_file.remove_stamp(source)
	} catch {
		/* not ours to remove; counting it out is the whole requirement */
	}
}

function live_reservation(source: string, read: StartReader): Reservation | undefined {
	const reservation = read_reservation(source)

	if (reservation === undefined) return undefined
	if (is_running(reservation, read)) return reservation

	sweep_marker(source)

	return undefined
}

// An unreadable temp directory answers "no other reservation", the direction that admits rather than
// stalls a run on a guess. The suffix leaves out `replace_stamp`'s in-flight temporary copy of a marker,
// which would otherwise count one place twice.
function marker_files(directory: string): Array<string> {
	try {
		return readdirSync(directory).filter(
			(name) => name.startsWith(RESERVED_PREFIX) && name.endsWith(RESERVED_SUFFIX),
		)
	} catch {
		return []
	}
}

// `read` answers each reservation's process start; a caller holding a fresh process snapshot passes a
// reader over it (`lane_process_table.start_reader`) so the check spawns no `ps` per reservation.
function live_reservations(
	directory: string = PLATFORM_TEMP_ROOT,
	read: StartReader = process_identity.read_start,
): Array<LiveReservation> {
	return marker_files(directory).flatMap((name) => {
		const reservation = live_reservation(path.join(directory, name), read)

		return reservation === undefined ? [] : { key: name, reservation }
	})
}

// **A stopped owner's place is not counted, and its marker stays** (joshuafolkken/kit#8869): `lane:pause`
// sends SIGSTOP, so a paused lane's step keeps a marker it is not using while its process lives. The
// marker is left for the next read, which counts it again once `lane:resume` lets the process run.
function counted_reservations(directory: string = PLATFORM_TEMP_ROOT): Array<LiveReservation> {
	const live = live_reservations(directory)
	const stopped = process_state.stopped_pids(live.map((entry) => entry.reservation.pid))

	return live.filter((entry) => !stopped.has(entry.reservation.pid))
}

// `Math.max` propagates `NaN` rather than clamping it, so an unusable budget is caught before it could
// make every comparison false and admit everything — the hole `gate-plan.ts` closes for the same reason.
function normalize_budget(budget: number): number {
	return Number.isFinite(budget) ? Math.max(MIN_BUDGET, Math.floor(budget)) : MIN_BUDGET
}

// **Replaced atomically, never unlinked and recreated**: the admitted rewrite lands on a marker other
// lanes are polling, and a reader that hit the gap between an unlink and its create would see the ledger
// without this place and admit past it.
function report_wait(line: string): void {
	process.stderr.write(`${line}\n`)
}

interface WaitContext extends TimingConfig {
	read_machine: () => Promise<MachineReading>
	report: (line: string) => void
	record_wait: WaitSink | undefined
	key: string
	target: string
	directory: string
	budget: number
	deadline: number
	fields: ReservationFields
	busy_samples: Array<BusySample>
	// Unset until the first reading of the machine (`busy_average.with_ease`).
	ease?: LoadEase | undefined
	// When the wait last said so on stderr; unset until its first line (`core-budget-poll.ts`).
	reported_at?: number | undefined
	// When the claim last became memory-stalled; unset while it is not (`core-budget-poll.ts`).
	stalled_since?: number | undefined
}

// **A claim alone in the ledger reads the machine too** (joshuafolkken/kit#4238): load outside the
// ledger saturates the CPU whether or not another claim is in it. The busy cores are the mean of this
// wait's recent readings of load outside the ledger (`busy-average.ts`). That load holds every claim but
// the first waiter, which it narrows instead (`core_admission.is_admitted`, joshuafolkken/kit#4313) unless
// the run queue reads the machine overloaded (`machine_capacity.machine_budget`, joshuafolkken/kit#4361).
async function poll_admission(context: WaitContext): Promise<Admission | undefined> {
	try {
		return await core_budget_poll.poll_admission(context, counted_reservations(context.directory))
	} catch (error) {
		sweep_marker(context.target)
		throw error
	}
}

// Poll until non-unit memory fits. Unit launchers retain their downstream worker sizing.
async function await_admission(context: WaitContext): Promise<Admission> {
	const admission = await poll.wait_for(async () => await poll_admission(context), {
		interval_ms: context.poll_interval_ms,
		sleeper: context.sleep,
	})

	await core_wait_record.record_admitted(context.fields, context.now(), {
		sink: context.record_wait,
		admission,
	})

	return admission
}

// What a wait reads the machine through, reports its start to and records its length in.
function resolve_ports(
	options: ReserveOptions,
): Pick<WaitContext, 'read_machine' | 'report' | 'record_wait'> {
	return {
		read_machine: options.read_machine ?? machine_capacity.read_machine,
		report: options.report ?? report_wait,
		record_wait: options.record_wait,
	}
}

function claim(weight: number, options: ReserveOptions = {}): WaitContext {
	const timing = core_budget_timing.resolve_timing(options)
	const directory = options.directory ?? PLATFORM_TEMP_ROOT
	const claimed_at = timing.now()
	const name = marker_name(randomUUID())
	const target = path.join(directory, name)
	const fields = claim_fields(weight, claimed_at, options)

	write_reservation(target, fields)

	return {
		...timing,
		key: name,
		target,
		directory,
		budget: normalize_budget(options.budget ?? availableParallelism()),
		deadline: claimed_at + timing.wait_cap_ms,
		fields,
		busy_samples: [],
		...resolve_ports(options),
	}
}

async function reserve(weight: number, options: ReserveOptions = {}): Promise<Handle> {
	const context = claim(weight, options)
	const admission = await await_admission(context)

	return { target: context.target, admission }
}

// A resident scheduler polls the same claim between child-collection passes instead of blocking
// its monitoring loop. The waiting marker remains visible until admission or explicit release.
async function poll_claim(context: WaitContext): Promise<Handle | undefined> {
	const admission = await poll_admission(context)

	if (admission === undefined) return undefined

	await core_wait_record.record_admitted(context.fields, context.now(), {
		sink: context.record_wait,
		admission,
	})

	return { target: context.target, admission }
}

// The claims waiting in the ledger now, for a `run:board` running in `home`.
function budget_waits(options: WaitsOptions = {}): Array<BudgetWait> {
	const { directory = PLATFORM_TEMP_ROOT, now = Date.now(), home = process.cwd() } = options

	return core_wait.waits_of(live_reservations(directory, options.read), now, home)
}

function release(handle: { target: string }): void {
	sweep_marker(handle.target)
}

// The whole reservation lifetime around a step: claim a place, wait for admission, run, and free the
// place on any exit. `finally`, so a step that threw still releases its cores. The step is told how it was
// admitted, so the gate can report one that started past the budget, and the claim's ledger key.
async function with_core_reservation<T>(
	weight: number,
	run: (admission: Admission, key: string) => Promise<T>,
	options: ReserveOptions = {},
): Promise<T> {
	const handle = await reserve(weight, options)

	try {
		return await run(handle.admission, path.basename(handle.target))
	} finally {
		release(handle)
	}
}

// Whether a parent's claim already covers this process — a held parent command, or a unit suite this
// runs inside — so a command claims nothing, and one that sizes its claim need not size it.
function is_covered(): boolean {
	return held_mark.is_held() || unit_worker_share.is_nested_run()
}

// **A command's reservation: the gate's claim, unless a parent already holds the cores**
// `josh-logic.ts` calls this around every command that declares a weight.
// Each command then only declares its weight, and no command carries a copy of the claim, run and
// release steps. A solo run is admitted on the first read, so a run with room on the machine starts
// with no wait. A command inside a unit suite claims nothing either, for the reason `reserved-run.ts`
// gives: the suite's own reservation already covers it, and a place claimed there would wait on it.
async function with_command_reservation<T>(
	weight: number,
	run: () => Promise<T>,
	options: ReserveOptions = {},
): Promise<T> {
	if (is_covered()) return await run()

	return await with_core_reservation(
		weight,
		async (_admission, key) => await held_mark.with_held_mark(run, key),
		options,
	)
}

// The unit claim the parent command holds for this process (`with_command_reservation`), or
// `undefined` where none does. A held claim that is not a unit suite's says nothing about workers.
function held_unit_claim(directory: string = PLATFORM_TEMP_ROOT): Reservation | undefined {
	const key = held_mark.held_reservation()

	if (key === undefined) return undefined

	const held = live_reservations(directory).find((entry) => entry.key === key)

	return held?.reservation.is_unit === true ? held.reservation : undefined
}

const core_budget = {
	CORE_WEIGHTS: core_weights.CORE_WEIGHTS,
	HELD_KEY: held_mark.HELD_KEY,
	HELD_VALUE: held_mark.HELD_VALUE,
	MEMORY_MB: core_weights.MEMORY_MB,
	RESERVED_PREFIX,
	admitted_keys: core_admission.admitted_keys,
	admitted_load: core_admission.admitted_load,
	budget_waits,
	claim,
	counted_reservations,
	describe_overflow: core_admission.describe_overflow,
	held_unit_claim,
	is_covered,
	is_held: held_mark.is_held,
	live_reservations,
	poll_claim,
	release,
	reserve,
	transfer: core_reservation.transfer,
	with_command_reservation,
	with_core_reservation,
	with_held_mark: held_mark.with_held_mark,
}

export type { Handle, LiveReservation, ReserveOptions, WaitContext }
export type { Reservation } from './core-reservation'
export { core_budget }

export { type Admission } from './core-admission'
