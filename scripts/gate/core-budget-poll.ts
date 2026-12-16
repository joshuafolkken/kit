import { MS_PER_SECOND } from '#scripts/lib/timeouts'
import { busy_average } from './busy-average'
import { core_admission, type Admission, type Overflow } from './core-admission'
import type { LiveReservation, WaitContext } from './core-budget'
import { core_budget_timing } from './core-budget-timing'
import { core_reservation } from './core-reservation'
import { core_wait, type WaitReason } from './core-wait'
import { core_weights } from './core-weights'
import { machine_capacity, type MachineBudget, type MachineReading } from './machine-capacity'

function check_measurement(command: string, reading: MachineReading): void {
	if (reading.memory_supported === true && !Number.isFinite(reading.available_mb)) {
		throw new Error(`${command}: memory measurement failed; admission refused`)
	}
}

function check_capacity(command: string, requested: number, total_mb: number | undefined): void {
	if (total_mb === undefined) return

	if (requested > total_mb) {
		throw new Error(
			`${command}: requested ${String(requested)} MB exceeds physical memory ${String(total_mb)} MB`,
		)
	}
}

function check_memory(context: WaitContext, reading: MachineReading): void {
	const requested = context.fields.memory_mb ?? 0

	if (requested === 0) return
	const command = context.fields.command ?? 'a step'
	const minimum =
		context.fields.is_unit === true ? requested / Math.max(1, context.fields.weight) : requested

	check_measurement(command, reading)
	check_capacity(command, minimum, reading.total_mb)
}

interface Reading {
	budget: MachineBudget
	reading: MachineReading
	// The cores the admitted claims hold (`core_admission.ledger_load`), recorded with the admission.
	reserved_cores: number
}

async function current_reading(
	context: WaitContext,
	reservations: ReadonlyArray<LiveReservation>,
): Promise<Reading> {
	const reading = await context.read_machine()
	const ledger = core_admission.ledger_load(reservations, context.now())

	check_memory(context, reading)
	context.busy_samples = busy_average.with_reading(
		context.busy_samples,
		reading,
		ledger.cores,
		context.now(),
	)
	const mean = busy_average.averaged(reading, context.busy_samples, ledger.cores)

	context.ease = busy_average.with_ease(context.ease, mean.busy_cores, context.now())

	return {
		budget: machine_capacity.machine_budget(context.budget, mean, ledger),
		reading,
		reserved_cores: ledger.cores,
	}
}

interface Decision extends Reading {
	granted: number | undefined
	overflow?: Overflow | undefined
	reason: string
}

function admit(context: WaitContext, decision: Decision): Admission {
	const admitted_at = context.now()
	const { granted, overflow, reason, budget, reading, reserved_cores } = decision

	core_reservation.write_reservation(context.target, { ...context.fields, admitted_at, granted })

	return {
		overflow,
		granted,
		waited_ms: admitted_at - context.fields.claimed_at,
		decision: { reason, budget, reading, reserved_cores },
	}
}

function is_report_due(context: WaitContext, now: number): boolean {
	const { reported_at } = context

	return (
		reported_at === undefined || now - reported_at >= core_budget_timing.WAIT_REPORT_INTERVAL_MS
	)
}

// The first line of a wait, then the same line with the time waited every report interval
// (joshuafolkken/kit#9854), so a wait that runs on is never silent past its first line.
function report_waiting(context: WaitContext, reason: WaitReason): void {
	const now = context.now()

	if (!is_report_due(context, now)) return
	const line = core_wait.wait_line(context.fields.command, reason)
	const waited_s = Math.round((now - context.fields.claimed_at) / MS_PER_SECOND)
	const is_first = context.reported_at === undefined

	context.report(is_first ? line : `${line} (still waiting, ${String(waited_s)}s)`)
	context.reported_at = now
}

function mark_waiting(context: WaitContext, reason: WaitReason): void {
	if (context.fields.wait_reason !== reason) {
		context.fields = { ...context.fields, wait_reason: reason }
		core_reservation.write_reservation(context.target, context.fields)
	}

	report_waiting(context, reason)
}

function spent_reason(
	context: WaitContext,
	reservations: ReadonlyArray<LiveReservation>,
	budget: MachineBudget,
): string | undefined {
	const now = context.now()

	if (now >= context.deadline) return 'cpu-deadline'
	const busy_cores = busy_average.mean_busy(context.busy_samples)
	const room = { busy_cores, cores: context.budget, now }

	return busy_average.is_unrelieved(context.ease, now, context.ease_window_ms) &&
		core_wait.is_held_in_vain(context.key, reservations, budget, room)
		? 'cpu-unrelieved'
		: undefined
}

// **While memory is pressured, a claim as large as ESLint's never overflows** (joshuafolkken/kit#8473).
// Compression and swap keep the free figure optimistic under pressure, so the memory check passed a
// second ESLint claim on the CPU's overflow and the machine ran out of memory. Smaller claims keep
// overflowing, so a saturated CPU still makes progress. ESLint's claim, not the largest declared one:
// its whole-tree peak footprint (joshuafolkken/kit#8840) is past the type check's, so the type check
// keeps overflowing; a unit suite of enough workers to reach it is held under pressure too.
const LARGE_CLAIM_MB = core_weights.MEMORY_MB.lint

function is_large_under_pressure(context: WaitContext, budget: MachineBudget): boolean {
	return budget.memory_pressured === true && (context.fields.memory_mb ?? 0) >= LARGE_CLAIM_MB
}

function overflow_reason(
	context: WaitContext,
	reservations: ReadonlyArray<LiveReservation>,
	budget: MachineBudget,
): string | undefined {
	if (
		context.fields.is_strict_admission === true ||
		is_large_under_pressure(context, budget) ||
		core_admission.is_memory_held(context.key, reservations, budget)
	) {
		return undefined
	}

	return spent_reason(context, reservations, budget)
}

function overflow_of(
	context: WaitContext,
	reservations: ReadonlyArray<LiveReservation>,
	decision: Decision,
): Admission {
	const held = core_admission.with_grant(context.key, reservations, decision.granted)
	const overflow = {
		waited_ms: context.now() - context.fields.claimed_at,
		ledger: core_admission.sum_load(held),
		budget: decision.budget,
	}

	return admit(context, { ...decision, overflow })
}

function fit_reason(
	context: WaitContext,
	reservations: ReadonlyArray<LiveReservation>,
	budget: MachineBudget,
): string {
	const requested = context.fields.memory_mb ?? 0

	if (context.fields.is_unit === true && requested > budget.memory_mb) {
		return 'unit-memory-narrowing'
	}

	const strict = { ...budget, busy_excess: 0, is_overloaded: true }

	return core_admission.is_admitted(context.key, reservations, strict)
		? 'budget-fit'
		: 'cpu-first-waiter'
}

// **A claim over the whole memory budget on its own is refused after `MEMORY_WAIT_CAP_MS`**
// (joshuafolkken/kit#9854). Claims behind it pass it meanwhile (`core_admission.is_memory_stalled`); a
// claim still past the budget that long waits on memory that is not coming back, and admitted it would
// start where the machine has no room (joshuafolkken/kit#4451). **The cap runs from when the stall
// began, not from the claim**: a claim held by ledger memory for longer than the cap is not refused on
// its first stalled poll, and any poll that is not stalled starts the count again.
function stalled_ms(context: WaitContext, budget: MachineBudget): number {
	if (!core_admission.is_memory_stalled(context.fields, budget)) {
		context.stalled_since = undefined

		return 0
	}

	context.stalled_since ??= context.now()

	return context.now() - context.stalled_since
}

function check_stalled(context: WaitContext, budget: MachineBudget): void {
	const waited_ms = stalled_ms(context, budget)
	const { fields } = context

	if (waited_ms < core_budget_timing.MEMORY_WAIT_CAP_MS) return

	const requested = `requested ${String(fields.memory_mb)} MB`
	const over = `over the memory budget ${String(Math.round(budget.memory_mb))} MB`
	const waited = `${String(Math.round(waited_ms / MS_PER_SECOND))}s`

	throw new Error(
		`${fields.command ?? 'a step'}: ${requested} stayed ${over} for ${waited}; admission refused`,
	)
}

async function stall_checked_reading(
	context: WaitContext,
	reservations: ReadonlyArray<LiveReservation>,
): Promise<Reading> {
	const reading = await current_reading(context, reservations)

	check_stalled(context, reading.budget)

	return reading
}

async function poll_admission(
	context: WaitContext,
	reservations: ReadonlyArray<LiveReservation>,
): Promise<Admission | undefined> {
	const current = await stall_checked_reading(context, reservations)
	const granted = core_admission.narrowed_weight(context.key, reservations, current.budget.cores)
	const reason = core_wait.hold_reason(context.key, reservations, current.budget, granted)

	if (reason === undefined) {
		return admit(context, {
			...current,
			granted,
			reason: fit_reason(context, reservations, current.budget),
		})
	}

	const overflow = overflow_reason(context, reservations, current.budget)

	if (overflow !== undefined) {
		return overflow_of(context, reservations, { ...current, granted, reason: overflow })
	}

	mark_waiting(context, reason)

	return undefined
}

const core_budget_poll = { poll_admission }

export { core_budget_poll }
