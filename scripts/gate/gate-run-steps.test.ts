import { test_related_deferred } from '#scripts/test/test-related-deferred'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { check_cpu } from './check-cpu'
import { check_reuse } from './check-reuse'
import { core_budget } from './core-budget'
import { free_cores } from './free-cores'
import { gate_labels } from './gate-labels'
import { gate_plan } from './gate-plan'
import { UNIT_WORKER_FLAG } from './gate-steps'
import { gate_test_fixture } from './gate-test-fixture'

vi.mock('execa', () => ({
	execa: vi.fn(),
}))

vi.mock('./type-check-step', () => ({
	type_check_step: {
		resolve_type_check_args: async (): Promise<ReadonlyArray<string>> => ['josh', 'check'],
	},
}))

const { gate_run_steps } = await import('./gate-run-steps')
const execa_module = await import('execa')
const mocked_execa = vi.mocked(execa_module.execa)

const MEASURED_CORES = 11
const SERIAL_PLAN = gate_plan.plan_of(1)
const UNRESERVED_BUDGET = { available_cores: MEASURED_CORES, is_reserved: false }
const TAKEN_AT = '2026-10-16T01:02:03.000Z'

async function fake_execa(): Promise<ReturnType<typeof gate_test_fixture.fake_result>> {
	return gate_test_fixture.fake_result(0, '')
}

// The free memory is the machine's, so a reserved unit step reads a pinned one.
function stub_memory_workers(memory_workers: number | undefined): void {
	vi.spyOn(free_cores, 'read').mockResolvedValue({ cores: undefined, memory_workers })
}

function unit_step_args(): string | undefined {
	return mocked_execa.mock.calls
		.map((call) => JSON.stringify(call[1]))
		.find((text) => text.includes(UNIT_WORKER_FLAG))
}

// joshuafolkken/kit#4609: the pool starts the checks in the order `resolve_concurrency` counted them,
// so a zero-weight check never queues behind one waiting for cores.
describe('run_gate_steps — the start order', () => {
	beforeEach(() => {
		mocked_execa.mockImplementation(gate_test_fixture.as_execa_implementation(fake_execa))
	})

	it('starts the zero-weight checks first and reports in declaration order', async () => {
		const plan = gate_plan.plan_of(1, undefined, gate_plan.select_gate_checks(false, true, false))

		const results = await gate_run_steps.run_gate_steps(plan, { budget: UNRESERVED_BUDGET })
		const started = mocked_execa.mock.calls.map((call) => JSON.stringify(call[1]))

		expect(started[0]).toContain('behavior')
		// The type check is the last of the two-core checks; the one-core spell check starts before both.
		expect(started.at(-1)).toContain('"check"')
		expect(results.map((result) => result.label)).toEqual(plan.checks.map((check) => check.label))
	})
})

// The type-program check a spawned step runs, read from its `josh <target>` arguments.
function program_of(args: unknown): string | undefined {
	const targets = Array.isArray(args) ? args : []

	return [gate_labels.LINT_LABEL, gate_labels.TYPE_CHECK_LABEL].find((label) =>
		targets.includes(label),
	)
}

// joshuafolkken/kit#7031: a lane's gate held the tsc and the type-aware ESLint programs at once.
describe('run_gate_steps — the type-program checks', () => {
	it('starts the type check only after the lint has ended, however wide the pool', async () => {
		const events: Array<string> = []

		mocked_execa.mockImplementation(
			gate_test_fixture.as_execa_implementation(async (_command, args) => {
				const program = program_of(args)

				if (program !== undefined) events.push(`start:${program}`)
				await new Promise((resolve) => setTimeout(resolve, 0))
				if (program !== undefined) events.push(`end:${program}`)

				return gate_test_fixture.fake_result(0, '')
			}),
		)

		await gate_run_steps.run_gate_steps(gate_plan.plan_of(MEASURED_CORES), {
			budget: UNRESERVED_BUDGET,
		})

		expect(events).toStrictEqual([
			`start:${gate_labels.LINT_LABEL}`,
			`end:${gate_labels.LINT_LABEL}`,
			`start:${gate_labels.TYPE_CHECK_LABEL}`,
			`end:${gate_labels.TYPE_CHECK_LABEL}`,
		])
	})
})

// joshuafolkken/kit#3903: a check whose inputs did not move since its record is reused, not run.
describe('run_gate_steps — a reused check', () => {
	beforeEach(() => {
		mocked_execa.mockImplementation(gate_test_fixture.as_execa_implementation(fake_execa))
	})

	it('starts no process for a reused check and reports when it last passed', async () => {
		const reused = new Map([[gate_labels.LINT_LABEL, TAKEN_AT]])

		const results = await gate_run_steps.run_gate_steps(SERIAL_PLAN, {
			budget: UNRESERVED_BUDGET,
			reused,
		})
		const lint = results.find((result) => result.label === gate_labels.LINT_LABEL)

		expect(mocked_execa).toHaveBeenCalledTimes(SERIAL_PLAN.checks.length - 1)
		expect(lint).toMatchObject({ exit_code: 0, elapsed_ms: 0, reused_at: TAKEN_AT })
	})

	it('runs every check when none is reused', async () => {
		const results = await gate_run_steps.run_gate_steps(SERIAL_PLAN, { budget: UNRESERVED_BUDGET })

		expect(mocked_execa).toHaveBeenCalledTimes(SERIAL_PLAN.checks.length)
		expect(results.every((result) => result.reused_at === undefined)).toBe(true)
	})
})

function step_of(label: string): { label: string; command_args: Array<string> } {
	return { label, command_args: ['josh', label] }
}

// joshuafolkken/kit#10077: a reused unit step prints the deferred count its own record carries.
describe('gate_run_steps.reused_result — the deferred count', () => {
	const DEFERRED = 3

	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('carries the note of the count the unit record holds', () => {
		vi.spyOn(check_reuse, 'recorded_deferred').mockReturnValue(DEFERRED)

		const result = gate_run_steps.reused_result(step_of(gate_labels.UNIT_LABEL), TAKEN_AT)

		expect(result.deferred_note).toBe(test_related_deferred.note_of(DEFERRED))
	})

	it('carries no note for a step other than the unit step', () => {
		vi.spyOn(check_reuse, 'recorded_deferred').mockReturnValue(DEFERRED)

		const result = gate_run_steps.reused_result(step_of(gate_labels.LINT_LABEL), TAKEN_AT)

		expect(result).not.toHaveProperty('deferred_note')
	})
})

// joshuafolkken/kit#4235: a unit claim admitted narrowed past the wait cap ran at its full width.
describe('run_gate_steps — a unit claim admitted narrowed', () => {
	const GRANTED = 2

	beforeEach(() => {
		vi.restoreAllMocks()
		mocked_execa.mockImplementation(gate_test_fixture.as_execa_implementation(fake_execa))
		stub_memory_workers(undefined)
	})

	it('marks only the unit step claim and runs it at the granted workers', async () => {
		const reservation = vi
			.spyOn(core_budget, 'with_core_reservation')
			.mockImplementation(
				async (_weight, run) => await run({ overflow: undefined, granted: GRANTED }, ''),
			)

		await gate_run_steps.run_gate_steps(SERIAL_PLAN, {
			budget: { ...UNRESERVED_BUDGET, is_reserved: true },
		})
		const marks = reservation.mock.calls.map((call) => [call[2]?.command, call[2]?.is_unit])
		const unit_args = mocked_execa.mock.calls
			.map((call) => JSON.stringify(call[1]))
			.find((text) => text.includes(UNIT_WORKER_FLAG))

		expect(marks).toContainEqual([`gate ${gate_labels.UNIT_LABEL}`, true])
		expect(marks.filter(([, is_unit]) => is_unit === true)).toHaveLength(1)
		expect(unit_args).toContain(`${UNIT_WORKER_FLAG}=${String(GRANTED)}`)
	})
})

// joshuafolkken/kit#4528: the gate's `--maxWorkers` skipped the guard's free-memory reading.
describe('run_gate_steps — the free memory', () => {
	const PLAN_CAP = 5
	const MEMORY_WORKERS = 2.5
	const CAPPED_PLAN = { ...SERIAL_PLAN, unit_worker_cap: PLAN_CAP }
	const RESERVED_BUDGET = { ...UNRESERVED_BUDGET, is_reserved: true }

	beforeEach(() => {
		vi.restoreAllMocks()
		mocked_execa.mockImplementation(gate_test_fixture.as_execa_implementation(fake_execa))
		vi.spyOn(core_budget, 'with_core_reservation').mockImplementation(
			async (_weight, run) => await run({ overflow: undefined }, ''),
		)
	})

	it('runs the unit step at the workers the free memory holds when they are fewer', async () => {
		stub_memory_workers(MEMORY_WORKERS)

		await gate_run_steps.run_gate_steps(CAPPED_PLAN, { budget: RESERVED_BUDGET })

		expect(unit_step_args()).toContain(`${UNIT_WORKER_FLAG}=${String(Math.floor(MEMORY_WORKERS))}"`)
	})

	it('keeps the plan cap where the memory could not be read', async () => {
		stub_memory_workers(undefined)

		await gate_run_steps.run_gate_steps(CAPPED_PLAN, { budget: RESERVED_BUDGET })

		expect(unit_step_args()).toContain(`${UNIT_WORKER_FLAG}=${String(PLAN_CAP)}"`)
	})
})

// joshuafolkken/kit#4451: whether a unit claim's wait for room paid off is read per run.
describe('run_gate_steps — each check claim', () => {
	const ASKED = 7
	const GRANTED = 3
	const WAITED_MS = 4200
	const RESERVED_BUDGET = { ...UNRESERVED_BUDGET, is_reserved: true }

	beforeEach(() => {
		vi.restoreAllMocks()
		mocked_execa.mockImplementation(gate_test_fixture.as_execa_implementation(fake_execa))
		stub_memory_workers(undefined)
	})

	it('returns a claimed check its asked width, its granted width and its wait', async () => {
		vi.spyOn(core_budget, 'with_core_reservation').mockImplementation(
			async (_weight, run) =>
				await run({ overflow: undefined, granted: GRANTED, waited_ms: WAITED_MS }, ''),
		)
		vi.spyOn(gate_plan, 'check_weight').mockReturnValue(ASKED)

		const results = await gate_run_steps.run_gate_steps(SERIAL_PLAN, { budget: RESERVED_BUDGET })

		expect(results[0]?.claim).toStrictEqual({
			requested: ASKED,
			granted: GRANTED,
			waited_ms: WAITED_MS,
		})
	})

	it('records a claim admitted as asked at its asked width, with no wait', async () => {
		vi.spyOn(core_budget, 'with_core_reservation').mockImplementation(
			async (_weight, run) => await run({ overflow: undefined }, ''),
		)
		vi.spyOn(gate_plan, 'check_weight').mockReturnValue(ASKED)

		const results = await gate_run_steps.run_gate_steps(SERIAL_PLAN, { budget: RESERVED_BUDGET })

		expect(results[0]?.claim).toStrictEqual({ requested: ASKED, granted: ASKED, waited_ms: 0 })
	})
})

// joshuafolkken/kit#4362: the gate ledger records each check's CPU from what the run returns.
describe('run_gate_steps — each check CPU', () => {
	const CHECK_CPU_MS = 1234

	beforeEach(() => {
		vi.restoreAllMocks()
		mocked_execa.mockImplementation(gate_test_fixture.as_execa_implementation(fake_execa))
	})

	it('returns the CPU each check that ran spent, and none for a reused one', async () => {
		vi.spyOn(check_cpu, 'check_cpu_reader').mockReturnValue(() => CHECK_CPU_MS)
		const reused = new Map([[gate_labels.LINT_LABEL, TAKEN_AT]])

		const results = await gate_run_steps.run_gate_steps(SERIAL_PLAN, {
			budget: UNRESERVED_BUDGET,
			reused,
		})
		const ran = results.filter((result) => result.label !== gate_labels.LINT_LABEL)
		const lint = results.find((result) => result.label === gate_labels.LINT_LABEL)

		expect(ran.map((result) => result.cpu_ms)).toStrictEqual(ran.map(() => CHECK_CPU_MS))
		expect(lint?.cpu_ms).toBeUndefined()
	})
})
