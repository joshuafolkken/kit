import { isDeepStrictEqual } from 'node:util'
import type { BudgetWait } from '#scripts/gate/core-wait'
import type { MachineSample } from '#scripts/gate/machine-capacity'
import { lane_await } from '#scripts/lane/lane-await'
import {
	lane_process_table,
	type ProcessTable,
	type TableRead,
} from '#scripts/lane/lane-process-table'
import { launch_timing } from '#scripts/lane/launch-timing'
import { MS_PER_SECOND } from '#scripts/lib/timeouts'
import type { BoardUsage } from './run-board-header'
import { run_board_idle, type IdleSince } from './run-board-idle'
import { run_board_machine, type MachineGauges, type MachineMark } from './run-board-machine'
import type { Quotas } from './run-board-quota-read'
import type { LocalRead } from './run-board-read'
import type { AgentSession } from './run-board-sessions'
import { run_board_state, type Pace } from './run-board-state'
import type { UsageMark } from './run-board-usage'
import { run_board_usage_board } from './run-board-usage-board'

// What `run:board` reads off this machine: the run's own stream and lanes, the process table and the
// machine's gauges. A live board reads them on a worker thread (`run-board-gather-worker.ts`), so no
// read stops the spinner; a single frame has no spinner to stop and reads them where it draws. **Two
// speeds**: the run's own stream and lanes are re-read no more often than `LOCAL_READ_MS`, because each
// read parses the whole stream and asks git twice, and a board left open all night would otherwise grow
// heavier as the run grew longer; the machine is sampled once a second — one `sysctl` takes a few
// milliseconds, and its gauges are the differences between consecutive samples.

const MACHINE_SAMPLE_MS = MS_PER_SECOND
const LOCAL_READ_SECONDS = 5
const LOCAL_READ_MS = LOCAL_READ_SECONDS * MS_PER_SECOND
const { is_due } = run_board_state
const { timed } = launch_timing

interface GatherPorts {
	// Every process on the machine, one `ps` (`lane-process-table.ts`); a read takes it at most once
	// and hands it to both readers below, so the lane count and the usage columns read one instant.
	read_table: TableRead
	// `undefined` when no run has started here.
	read_local: (table: TableRead) => Promise<LocalRead | undefined>
	read_machine: () => Promise<MachineSample>
	// The claims waiting in the core budget, read on the machine's second; none where it is not given.
	// Handed the round's snapshot, so each claim's liveness reads its start there rather than a `ps`.
	read_waits?: ((table: ProcessTable | undefined) => Array<BudgetWait>) | undefined
	// Every process and its lane, the last reading's lanes reused (`run-board-usage-read.ts`).
	read_usage: (before: UsageMark | undefined, table: TableRead) => Promise<UsageMark | undefined>
	// The usage-limit windows' held readings (`run-board-quota-held.ts`); none where it is not given.
	read_quotas?: (() => Promise<Quotas>) | undefined
	// The Claude sessions at work here and their agents (`run-board-sessions.ts`), read on the machine's
	// second; none where it is not given. Handed the round's snapshot as `read_waits` is.
	read_sessions?: ((table: ProcessTable | undefined) => ReadonlyArray<AgentSession>) | undefined
	// Whether the reads go on — a live board — so a usage reading has the last one to compare against.
	is_live: boolean
	now: () => number
	sleep: (ms: number) => Promise<void>
}

// What a frame draws from the reads, as a worker hands it over.
interface GatherRead {
	// The last local read, drawn until the next is due; `undefined` when no run had started.
	local: LocalRead | undefined
	read_ms: number | undefined
	// When each lane the reads found idle was first read so (`run-board-idle.ts`).
	idle_since: IdleSince
	gauges: MachineGauges | undefined
	// Each lane's and each process group's usage, `undefined` where none could be read.
	usages: BoardUsage | undefined
	budget_waits: ReadonlyArray<BudgetWait>
	// Claude's and Codex's usage-limit windows; `undefined` where no reader is given.
	quotas?: Quotas | undefined
	// The Claude sessions at work here; `undefined` where no reader is given.
	sessions?: ReadonlyArray<AgentSession> | undefined
	// When the reads last failed; `undefined` once a read has answered since.
	read_failed_ms?: number | undefined
	// Why they failed, the first line of the error; cleared with `read_failed_ms`.
	read_error?: string | undefined
}

interface GatherState extends GatherRead {
	// The last machine sample, which the next one is compared against.
	machine: MachineMark | undefined
	// The read the last sample was taken on, which the next sample is due a second after.
	sampled_ms: number | undefined
	// The last process reading, which the next one is compared against.
	usage: UsageMark | undefined
}

// The reads a frame draws from, taken as it asks.
type Gatherer = (pace: Pace) => Promise<GatherRead>

const FRESH_GATHER: GatherState = {
	local: undefined,
	read_ms: undefined,
	idle_since: run_board_idle.NO_IDLE,
	gauges: undefined,
	usages: undefined,
	budget_waits: [],
	machine: undefined,
	sampled_ms: undefined,
	usage: undefined,
}

// The process snapshot and the pace the reads are taken at, shared by the reads.
interface Snapshot {
	pace: Pace
	table: TableRead
}

interface SnapshotAt extends Snapshot {
	now_ms: number
}

async function read_at(
	state: GatherState,
	ports: GatherPorts,
	at: SnapshotAt,
): Promise<GatherState> {
	const fresh = await ports.read_local(at.table)
	const local = isDeepStrictEqual(state.local, fresh) ? state.local : fresh
	const idle = run_board_idle.since_of(state.idle_since, local?.idle_lanes ?? [], at.now_ms)
	const idle_since = isDeepStrictEqual(state.idle_since, idle) ? state.idle_since : idle

	return { ...state, local, read_ms: at.now_ms, idle_since }
}

// A single frame has no earlier read to confirm an idle lane against (`run-board-idle.ts`).
function is_unconfirmed(before: GatherState, read: GatherState, pace: Pace): boolean {
	return pace === 'settled' && before.read_ms === undefined && read.idle_since.size > 0
}

// The reads over a snapshot taken now.
function fresh_snapshot(ports: GatherPorts, pace: Pace): Snapshot {
	return { pace, table: lane_process_table.shared(ports.read_table) }
}

// The lane read and the reads after it share one snapshot; a confirmation taken after the wait reads
// a snapshot of its own and hands it on, so no lane is counted from the state before the wait.
async function reread(
	state: GatherState,
	ports: GatherPorts,
	snapshot: Snapshot,
): Promise<{ read: GatherState; snapshot: Snapshot }> {
	const now_ms = ports.now()

	if (!is_due(state.read_ms, LOCAL_READ_MS, now_ms)) return { read: state, snapshot }

	const read = await read_at(state, ports, { now_ms, ...snapshot })

	if (!is_unconfirmed(state, read, snapshot.pace)) return { read, snapshot }

	await ports.sleep(lane_await.RECONFIRM_MS)

	const later = fresh_snapshot(ports, snapshot.pace)

	return { read: await read_at(read, ports, { now_ms: ports.now(), ...later }), snapshot: later }
}

// The machine and the quotas, which read no process snapshot, so they are taken beside the lane read
// (joshuafolkken/kit#7931); `undefined` when no sample is due.
interface Sampled {
	machine: MachineMark
	quotas: Quotas | undefined
}

// The sample is timed when it is taken, and due by the same clock the round's sample is stamped with.
async function sample(
	state: GatherState,
	ports: GatherPorts,
	now_ms: number,
): Promise<Sampled | undefined> {
	if (!is_due(state.sampled_ms, MACHINE_SAMPLE_MS, now_ms)) return undefined

	const at_ms = ports.now()
	const [machine_sample, quotas] = await Promise.all([
		timed('machine', ports.read_machine),
		timed('quotas', async () => await ports.read_quotas?.()),
	])

	return { machine: { sample: machine_sample, at_ms }, quotas }
}

// The waits, the sessions and the usages read the lane read's snapshot, so they follow it.
async function resample(
	state: GatherState,
	ports: GatherPorts,
	at: SnapshotAt,
	sampled: Sampled | undefined,
): Promise<GatherState> {
	if (sampled === undefined) return state

	const gauges = run_board_machine.gauges_of(state.machine, sampled.machine)
	const budget_waits = ports.read_waits?.(await at.table()) ?? []
	const sessions = await timed('sessions', async () => ports.read_sessions?.(await at.table()))
	const usages = await timed(
		'usages',
		async () => await run_board_usage_board.read_usages(state, ports, at.table),
	)
	const read = { ...usages, ...sampled, gauges, budget_waits, sessions }

	return { ...state, ...read, sampled_ms: at.now_ms }
}

// Handed the round's state as soon as its lane read lands, ahead of the usages (joshuafolkken/kit#8134).
type OnLocal = (read: GatherState) => void

// Only the first read or changed lane data is handed early; read timestamps alone draw no new frame.
async function reread_handed(
	state: GatherState,
	ports: GatherPorts,
	snapshot: Snapshot,
	on_local: OnLocal | undefined,
): Promise<{ read: GatherState; snapshot: Snapshot }> {
	const reread_result = await reread(state, ports, snapshot)
	const { read } = reread_result

	if (
		state.read_ms === undefined ||
		read.local !== state.local ||
		read.idle_since !== state.idle_since
	) {
		on_local?.(read)
	}

	return reread_result
}

// One round of the reads. The process snapshot is read once, by whichever of the lane read and the
// usages asks first.
async function gather(
	state: GatherState,
	ports: GatherPorts,
	pace: Pace,
	on_local?: OnLocal,
): Promise<GatherState> {
	const now_ms = ports.now()
	const [{ read, snapshot }, sampled] = await Promise.all([
		reread_handed(state, ports, fresh_snapshot(ports, pace), on_local),
		sample(state, ports, now_ms),
	])

	return await resample(read, ports, { now_ms, ...snapshot }, sampled)
}

// What a frame draws, without the marks the next reads compare against.
function read_of(state: GatherState): GatherRead {
	const { local, read_ms, idle_since, gauges, usages, budget_waits, quotas, sessions } = state
	const { read_failed_ms, read_error } = state
	const marks = { read_failed_ms, read_error }

	return { local, read_ms, idle_since, gauges, usages, budget_waits, quotas, sessions, ...marks }
}

// A single frame's reads, taken afresh each time it is drawn.
function frame_gatherer(ports: GatherPorts): Gatherer {
	return async (pace) => read_of(await gather(FRESH_GATHER, ports, pace))
}

const run_board_gather = {
	FRESH_GATHER,
	LOCAL_READ_MS,
	MACHINE_SAMPLE_MS,
	frame_gatherer,
	gather,
	read_of,
}

export { run_board_gather }
export type { GatherPorts, GatherRead, GatherState, Gatherer }
