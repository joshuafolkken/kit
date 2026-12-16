import { MS_PER_SECOND } from '#scripts/lib/timeouts'
import { core_budget_timing } from './core-budget-timing'
import type { LedgerLoad, MachineBudget, MachineReading } from './machine-capacity'

// The ledger's admission arithmetic, kept apart from the markers `core-budget.ts` reads and writes so
// that file stays under its line ceiling as the budget grew a memory side.
// Everything here is a pure function of the ledger it is handed.

// **How long an admitted claim's tool takes to reach its declared peak.** The machine reading holds only
// what a tool has already allocated, so a claim admitted moments ago is not in it yet: adding its
// declared memory back would admit the next claim into memory about to be taken — the concurrent start
// this ledger exists to stop. Until the window passes, the claim's memory counts only in `is_admitted`; a
// tool partway up is then counted twice, which costs a slower admission, never a swap. Its cores are in
// the reading from the start, so the window does not apply to them.
const RAMP_UP_MS = 30_000
// How long after a waiting claim's own claim a lighter claim may still pass it (`may_pass`): long
// enough for the related checks an edit triggers together, short enough that a heavy claim waits only
// for the claims already in flight.
const BYPASS_WINDOW_MS = 30_000
// How long after a heavier waiting claim a lighter one may still pass it: half the wait cap
// (`core-budget-timing.ts`), so the heavier claim still has the cap's second half to find its room before
// it starts narrowed or past the budget.
const WAIT_CAP_SHARE = 0.5
const HEAVIER_BYPASS_WINDOW_MS = core_budget_timing.WAIT_CAP_MS * WAIT_CAP_SHARE
// A narrowed unit claim still runs one worker: zero would run no test and report the suite green.
const MIN_GRANT = 1
// A unit claim narrowed to less than its asked weight over this waits rather than starts (`is_too_narrow`).
const NARROW_DIVISOR = 2

// What admission reads from a marker. `memory_mb` and `admitted_at` are optional because a marker an
// older `josh` wrote has neither: it declares no memory, and it counts as load from outside the ledger.
// `granted` is the narrower weight a unit claim was admitted at past the wait cap; once set, it is the
// load the claim holds.
interface LedgerReservation {
	weight: number
	claimed_at: number
	memory_mb?: number | undefined
	admitted_at?: number | undefined
	granted?: number | undefined
	is_unit?: boolean | undefined
	is_strict_admission?: boolean | undefined
	is_memory_pending?: boolean | undefined
	is_priority?: boolean | undefined
}

interface LedgerEntry {
	// The marker's filename, which is its identity in the ledger and the tiebreak when two reservations
	// share a claim time.
	key: string
	reservation: LedgerReservation
}

// A claim admitted at the wait cap rather than by room in the budget — the run went ahead past the
// budget, and the gate's summary says so.
interface Overflow {
	waited_ms: number
	ledger: LedgerLoad
	budget: MachineBudget
}

// `granted` is set only when a unit claim was narrowed to the room left at the wait cap. `waited_ms` is
// how long the claim waited, about one machine read's window for one admitted on its first read
// (joshuafolkken/kit#4451). `reserved_cores` is what the admitted claims held when it was decided, so a
// wait can be told apart from load outside the ledger (joshuafolkken/kit#8869).
interface AdmissionDecision {
	reason: string
	budget: MachineBudget
	reading: MachineReading
	reserved_cores?: number | undefined
}

interface Admission {
	overflow: Overflow | undefined
	granted?: number | undefined
	waited_ms?: number | undefined
	decision?: AdmissionDecision | undefined
}

function priority_rank(reservation: LedgerReservation): number {
	return reservation.is_priority === true ? 0 : 1
}

// Claim order, with the filename as the tiebreak so every reader agrees on the same ledger order
// however the wall clock rounded two near-simultaneous claims. **A priority claim
// (`core-priority.ts`) is ordered before every claim without the mark**, so it waits only for the room
// running claims hold and the priority claims before it (joshuafolkken/kit#5767).
function compare_claim(left: LedgerEntry, right: LedgerEntry): number {
	const by_priority = priority_rank(left.reservation) - priority_rank(right.reservation)

	if (by_priority !== 0) return by_priority

	const by_time = left.reservation.claimed_at - right.reservation.claimed_at

	return by_time === 0 ? left.key.localeCompare(right.key) : by_time
}

function add_load(totals: LedgerLoad, reservation: LedgerReservation): void {
	totals.cores += reservation.granted ?? reservation.weight
	totals.memory_mb += reservation.memory_mb ?? 0
}

function exceeds(totals: LedgerLoad, budget: LedgerLoad): boolean {
	return totals.cores > budget.cores || totals.memory_mb > budget.memory_mb
}

function sum_load(reservations: ReadonlyArray<LedgerEntry>): LedgerLoad {
	const load = { cores: 0, memory_mb: 0 }

	for (const entry of reservations) add_load(load, entry.reservation)

	return load
}

function is_waiting(entry: LedgerEntry): boolean {
	return entry.reservation.admitted_at === undefined
}

function fits(entries: ReadonlyArray<LedgerEntry>, limit: LedgerLoad): boolean {
	return !exceeds(sum_load(entries), limit)
}

// Where a claim stands in the ledger: the claims already running, whatever their place, and the
// claims still waiting ahead of it in claim order.
interface Placement {
	own: LedgerEntry
	is_oldest: boolean
	ahead: Array<LedgerEntry>
	running: Array<LedgerEntry>
}

// **A claim over the whole memory budget on its own is memory-stalled** (joshuafolkken/kit#9854): it
// waits on memory outside the ledger, which no claim finishing gives back. A unit claim narrows its
// workers to free memory, so it stalls only under pressure, as `is_memory_held` holds it.
function is_memory_stalled(reservation: LedgerReservation, budget: MachineBudget): boolean {
	if (reservation.is_unit === true && budget.memory_pressured !== true) return false

	return (reservation.memory_mb ?? 0) > budget.memory_mb
}

// **A memory-stalled waiter is not ahead of anyone** (joshuafolkken/kit#9854). Queued in front, it
// stopped every claim behind it for as long as it waited — a priority `lane:launch` included, so the
// priority order of `may_pass_waiter` does not keep it either. It is passed only while it could not
// run anyway; once the budget covers it, it is back ahead and claim order resumes. The stalled claim
// itself is refused after `MEMORY_WAIT_CAP_MS` (`core-budget-poll.ts`).
function is_ahead(entry: LedgerEntry, budget: MachineBudget): boolean {
	return is_waiting(entry) && !is_memory_stalled(entry.reservation, budget)
}

function place(
	key: string,
	reservations: ReadonlyArray<LedgerEntry>,
	budget: MachineBudget,
): Placement | undefined {
	const ordered = reservations.toSorted(compare_claim)
	const index = ordered.findIndex((entry) => entry.key === key)
	const own = ordered[index]

	if (own === undefined) return undefined

	return {
		own,
		is_oldest: index === 0,
		ahead: ordered.slice(0, index).filter((entry) => is_ahead(entry, budget)),
		running: ordered.filter((entry) => entry.key !== key && !is_waiting(entry)),
	}
}

// **The first waiting claim is held by the ledger, never by load from outside it**
// (joshuafolkken/kit#4313). Holding it on `busy_excess` (joshuafolkken/kit#4238) made a solo gate's unit
// claim wait out the cap behind one core of Claude sessions or editor load — work deferred, not removed.
// It is admitted against the cores the ledger leaves, and a unit claim narrows to the room the outside
// load leaves (`narrowed_weight`), so that load bounds its workers instead of its start. **On an
// overloaded machine it waits like any claim** (`is_overloaded`, joshuafolkken/kit#4361): every poll reads
// the load afresh, so it runs once the load falls back under the cap.
function first_waiter_limit(budget: MachineBudget): LedgerLoad {
	if (budget.is_overloaded === true) return budget

	return { cores: budget.cores + (budget.busy_excess ?? 0), memory_mb: budget.memory_mb }
}

// Whether `own` may pass one waiter ahead: any waiter claimed within the window before it, and a heavier
// one within the longer window (joshuafolkken/kit#4595) — a two-core `lint:related` queued for most of the
// cap behind a unit claim of five cores that the running claims had no room for. A claim never passes a
// priority waiter ahead of it, which would take the room that waiter was put first for.
function may_pass_waiter(own: LedgerReservation, waiter: LedgerReservation): boolean {
	const since_ms = own.claimed_at - waiter.claimed_at

	if (priority_rank(waiter) < priority_rank(own)) return false
	if (since_ms < BYPASS_WINDOW_MS) return true

	return waiter.weight > own.weight && since_ms < HEAVIER_BYPASS_WINDOW_MS
}

// **A light claim passes a waiting one only within a window of that one's claim** (#4313). A claim that
// fits the room the running claims leave runs instead of queueing behind a heavier claim that does not
// fit it; a claim made more than the window after a waiter — the heavier window after a heavier one
// (`may_pass_waiter`) — queues behind it, so a waiter is passed by a bounded set of claims and is never
// starved.
function may_pass({ own, ahead, running }: Placement, budget: MachineBudget): boolean {
	const is_passable = ahead.every((entry) => may_pass_waiter(own.reservation, entry.reservation))

	return is_passable && fits([...running, own], budget)
}

function fits_in_order({ own, ahead, running }: Placement, budget: MachineBudget): boolean {
	const limit = ahead.length === 0 ? first_waiter_limit(budget) : budget

	return fits([...running, ...ahead, own], limit)
}

// Non-unit memory cannot be narrowed or released by a CPU deadline. Unit launchers size their
// workers from free memory after admission; retain that exemption unless swap pressure holds them.
function is_memory_held(
	key: string,
	reservations: ReadonlyArray<LedgerEntry>,
	budget: MachineBudget,
): boolean {
	const placement = place(key, reservations, budget)

	if (placement === undefined) return false
	if (placement.own.reservation.is_unit === true && budget.memory_pressured !== true) return false

	return !fits([...placement.running, placement.own], {
		cores: Infinity,
		memory_mb: budget.memory_mb,
	})
}

// CPU-only exemption for the oldest claim; is_admitted checks memory before reaching it.
function runs_alone(placement: Placement, budget: MachineBudget): boolean {
	if (
		!placement.is_oldest ||
		placement.running.length > 0 ||
		placement.own.reservation.is_strict_admission === true
	) {
		return false
	}

	return budget.is_overloaded !== true
}

// **Admission: the oldest claim runs once nothing else does, then claim order, then a bounded pass.**
// The CPU exemption never lifts a memory hold. Later claims fit in order or make a bounded pass.
function is_admitted(
	key: string,
	reservations: ReadonlyArray<LedgerEntry>,
	budget: MachineBudget,
): boolean {
	const placement = place(key, reservations, budget)

	if (placement === undefined || is_memory_held(key, reservations, budget)) return false
	if (runs_alone(placement, budget)) return true

	return fits_in_order(placement, budget) || may_pass(placement, budget)
}

function mark_admitted(entries: Array<LedgerEntry>, key: string): void {
	const index = entries.findIndex((entry) => entry.key === key)
	const entry = entries[index]

	if (entry === undefined) return

	entries[index] = {
		...entry,
		reservation: { ...entry.reservation, admitted_at: entry.reservation.claimed_at },
	}
}

// **The keys one round of polls admits**, each claim polling in claim order and reading the ledger the
// claims before it left — an admitted claim is running for every claim after it, as its marker is.
function admitted_keys(
	reservations: ReadonlyArray<LedgerEntry>,
	budget: number,
	memory_budget = Infinity,
): Set<string> {
	const limit = { cores: budget, memory_mb: memory_budget }
	const ledger = [...reservations]
	const admitted = new Set<string>()

	for (const { key } of reservations.toSorted(compare_claim)) {
		if (!is_admitted(key, ledger, limit)) continue

		admitted.add(key)
		mark_admitted(ledger, key)
	}

	return admitted
}

function is_ramped(reservation: LedgerReservation, now: number): boolean {
	const { admitted_at } = reservation

	return (
		reservation.is_memory_pending !== true &&
		admitted_at !== undefined &&
		now - admitted_at >= RAMP_UP_MS
	)
}

// **The load the ledger already accounts for.** CPU use shows in the reading the moment a tool starts,
// so every admitted claim's cores count at once; memory grows as the tool allocates, so only the claims
// admitted long enough ago to be in the reading count their memory.
function ledger_load(reservations: ReadonlyArray<LedgerEntry>, now: number): LedgerLoad {
	const admitted = reservations.filter((entry) => entry.reservation.admitted_at !== undefined)
	const ramped = admitted.filter((entry) => is_ramped(entry.reservation, now))

	return { cores: sum_load(admitted).cores, memory_mb: sum_load(ramped).memory_mb }
}

function total_weight(reservations: ReadonlyArray<LedgerEntry>): number {
	return sum_load(reservations).cores
}

// **The weight a unit claim admitted past its wait (the cap, or outside load that does not ease) may take: the cores the admitted claims leave
// free, never below one worker and never above what it asked for.** Admitting it at full width put the
// ledger past the machine (joshuafolkken/kit#4235); a unit suite is the one tool whose width follows a
// number, so it narrows instead. `undefined` for any other claim, and for one that fits as asked.
function narrowed_weight(
	key: string,
	reservations: ReadonlyArray<LedgerEntry>,
	budget: number,
): number | undefined {
	const own = reservations.find((entry) => entry.key === key)?.reservation

	if (own?.is_unit !== true) return undefined

	const others = reservations.filter(
		(entry) => entry.key !== key && entry.reservation.admitted_at !== undefined,
	)
	const room = Math.max(MIN_GRANT, Math.floor(budget - total_weight(others)))

	return room >= own.weight ? undefined : room
}

// **A unit claim narrowed below half its asked width waits for room instead, until the wait cap**
// (joshuafolkken/kit#4167). vitest fixes its pool at start, so a width read off one busy instant holds for
// the whole suite after the cores come back: over seven days a run at three workers or fewer took a
// median 197 s against 76–90 s at seven, and 14 of the 18 slowest unit runs started that narrow. The
// wait costs at most the cap, past which the claim narrows as before; a narrowing to half or more — a
// core of editor load beside a solo gate — still starts at once (joshuafolkken/kit#4313).
function is_too_narrow(
	key: string,
	reservations: ReadonlyArray<LedgerEntry>,
	granted: number | undefined,
): boolean {
	if (granted === undefined) return false

	const own = reservations.find((entry) => entry.key === key)?.reservation

	return own !== undefined && granted * NARROW_DIVISOR < own.weight
}

// The ledger as it stands once `key` is admitted at `granted`, so the overflow it reports counts the
// narrowed weight rather than the one the claim asked for.
function with_grant<T extends LedgerEntry>(
	key: string,
	reservations: ReadonlyArray<T>,
	granted: number | undefined,
): Array<T> {
	if (granted === undefined) return [...reservations]

	return reservations.map((entry) =>
		entry.key === key ? { ...entry, reservation: { ...entry.reservation, granted } } : entry,
	)
}

// The weight actually running at once — what the reproduction test asserts stays within the budget.
function admitted_load(reservations: ReadonlyArray<LedgerEntry>, budget: number): number {
	const admitted = admitted_keys(reservations, budget)

	return total_weight(reservations.filter((entry) => admitted.has(entry.key)))
}

// The memory side of an overflow, so a claim held back by memory is not reported as a core shortfall.
// A budget that read no memory set no memory limit, and says nothing.
function describe_memory(ledger: LedgerLoad, budget: MachineBudget): string {
	if (!Number.isFinite(budget.memory_mb)) return ''

	return ` and ${String(Math.round(ledger.memory_mb))} MB of memory against ${String(Math.round(budget.memory_mb))} MB`
}

// The summary line for a claim admitted past the budget, or undefined for one that fitted.
function describe_overflow(admission: Admission): string | undefined {
	const { overflow } = admission

	if (overflow === undefined) return undefined

	const { ledger, budget } = overflow
	const waited = String(Math.round(overflow.waited_ms / MS_PER_SECOND))
	const cores = `the ledger held ${String(ledger.cores)} cores against a budget of ${String(budget.cores)}`

	return `started past the core budget after ${waited}s — ${cores}${describe_memory(ledger, budget)}`
}

const core_admission = {
	BYPASS_WINDOW_MS,
	HEAVIER_BYPASS_WINDOW_MS,
	RAMP_UP_MS,
	admitted_keys,
	admitted_load,
	compare_claim,
	describe_overflow,
	is_admitted,
	is_memory_held,
	is_memory_stalled,
	is_too_narrow,
	ledger_load,
	narrowed_weight,
	sum_load,
	with_grant,
}

export type { Admission, LedgerEntry, Overflow }
export { core_admission }
