import { availableParallelism, cpus } from 'node:os'
import { hanging_execa } from '#tools/test/hanging-execa'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { core_admission, type LedgerEntry } from './core-admission'
import { core_weights } from './core-weights'
import { machine_capacity, type MachineReading, type MemoryReading } from './machine-capacity'

vi.mock('execa', async () => {
	const { hanging_execa: stand_in } = await import('#tools/test/hanging-execa')

	return { execa: stand_in.spawn }
})

afterEach(() => {
	hanging_execa.reset()
	vi.restoreAllMocks()
})

// joshuafolkken/kit#3371: the core budget admitted against the core count whatever else the machine
// was running, so three lanes reached a load average of 16.8 on 11 cores and swapped memory nobody
// counted. The budget is now what the machine has free, less only the load outside the ledger.

const CORES = 11
const NO_LEDGER = { cores: 0, memory_mb: 0 }
const UNREAD: MachineReading = { busy_cores: undefined, available_mb: undefined }
const EIGHTEEN_GB = 18 * 1024 * 1024 * 1024
const AVAILABLE_MB = 4000
const LEDGER_MEMORY_MB = 2400
const LEDGER_CORES = 4
const PAGE_BYTES = 4096
// Counters since boot, swap in pages of hw.pagesize and the compressor in bytes, so the parser must
// turn both into whole MB.
const DARWIN_LEVEL = 'kern.memorystatus_level: 58'
const DARWIN_SYSCTL = [
	DARWIN_LEVEL,
	'vm.compressor.swapper.swapins_total: 256',
	'vm.compressor.swapper.swapouts_total: 512',
	'vm.compressor_input_bytes: 5242880',
	`hw.pagesize: ${String(PAGE_BYTES)}`,
].join('\n')

describe('machine_capacity.machine_budget — the budget the ledger admits against', () => {
	it('is the core count when nothing outside the ledger is busy', () => {
		const reading = { busy_cores: LEDGER_CORES, available_mb: AVAILABLE_MB }
		const ledger = { cores: LEDGER_CORES, memory_mb: 0 }

		expect(machine_capacity.machine_budget(CORES, reading, ledger).cores).toBe(CORES)
	})

	it('gives way to every busy core outside the ledger, the background included', () => {
		const external = 5
		const reading = { busy_cores: external, available_mb: AVAILABLE_MB }

		expect(machine_capacity.machine_budget(CORES, reading, NO_LEDGER).cores).toBe(CORES - external)
	})

	it('adds back the memory the admitted ledger already holds', () => {
		const reading = { busy_cores: 0, available_mb: AVAILABLE_MB }
		const ledger = { cores: 0, memory_mb: LEDGER_MEMORY_MB }

		expect(machine_capacity.machine_budget(CORES, reading, ledger).memory_mb).toBe(
			AVAILABLE_MB + LEDGER_MEMORY_MB,
		)
	})

	it('falls back to the core count and no memory limit when nothing could be read', () => {
		expect(machine_capacity.machine_budget(CORES, UNREAD, NO_LEDGER)).toEqual({
			cores: CORES,
			memory_mb: Infinity,
			busy_excess: 0,
			is_overloaded: false,
		})
	})
})

// joshuafolkken/kit#8473: an ESLint claim under its declared peak was added back whole, and the budget
// passed the machine.
describe('machine_capacity.machine_budget — claims under their declared memory', () => {
	const total_mb = 18_432
	const available_mb = 9400
	const reading = { busy_cores: 0, available_mb, total_mb }

	it('adds back no more than the memory in use, and never past the machine', () => {
		// The claims #8473 ran: the heap-cap ESLint claim beside the type check, past the memory in use.
		const ledger = {
			cores: 0,
			memory_mb: core_weights.ESLINT_HEAP_MB + core_weights.MEMORY_MB.type_check,
		}
		const { memory_mb } = machine_capacity.machine_budget(CORES, reading, ledger)

		expect(ledger.memory_mb).toBeGreaterThan(total_mb - available_mb)
		expect(memory_mb).toBeLessThanOrEqual(total_mb)
		expect(memory_mb).toBeLessThanOrEqual(available_mb + (total_mb - available_mb))
	})

	it('adds back the whole ledger while it is within the memory in use', () => {
		const ledger = { cores: 0, memory_mb: LEDGER_MEMORY_MB }

		expect(machine_capacity.machine_budget(CORES, reading, ledger).memory_mb).toBe(
			available_mb + LEDGER_MEMORY_MB,
		)
	})
})

// joshuafolkken/kit#10107: the add-back reached the whole machine, so two ESLint claims ran at once and
// left the OS and apps nothing.
const EIGHTEEN_GB_MB = 18_432
const SIXTEEN_GB_MB = 16_384
const TEN_GB_MB = 10_240
const ESLINT_MB = core_weights.MEMORY_MB.lint
const SPELLING_MB = 350
const FREE_MB = 10_137.6

function budget_mb(total_mb: number | undefined, available_mb: number, memory_mb: number): number {
	const reading = { busy_cores: 0, available_mb, total_mb }

	return machine_capacity.machine_budget(CORES, reading, { cores: 0, memory_mb }).memory_mb
}

function entry(key: string, memory_mb: number, admitted_at?: number): LedgerEntry {
	return { key, reservation: { weight: 1, memory_mb, claimed_at: 0, admitted_at } }
}

describe('machine_capacity.machine_budget — a machine near one lint’s size', () => {
	it('lets a second lint wait its turn instead of stalling it', () => {
		const memory_mb = budget_mb(TEN_GB_MB, TEN_GB_MB - ESLINT_MB, ESLINT_MB)
		const waiting = entry('second', ESLINT_MB)
		const claims = [entry('lint', ESLINT_MB, 0), waiting]
		const budget = { cores: CORES, memory_mb }

		expect(core_admission.is_memory_stalled(waiting.reservation, budget)).toBe(false)
		expect(core_admission.is_admitted('second', claims, budget)).toBe(false)
	})
})

describe('machine_capacity.machine_budget — memory kept for the OS and apps', () => {
	it('holds the second ESLint claim at the recorded reading (ac-a73c9e0e) (ac-dc59a62f)', () => {
		const running = [entry('lint', ESLINT_MB, 0), entry('spelling', SPELLING_MB, 0)]
		const memory_mb = budget_mb(EIGHTEEN_GB_MB, FREE_MB, ESLINT_MB + SPELLING_MB)
		const claims = [...running, entry('second', ESLINT_MB)]

		expect(core_admission.is_admitted('second', claims, { cores: CORES, memory_mb })).toBe(false)
	})

	it('adds back too little for two ESLint claims with no other claim running', () => {
		expect(budget_mb(EIGHTEEN_GB_MB, FREE_MB, ESLINT_MB)).toBeLessThan(ESLINT_MB * 2)
	})

	it('stays the free memory when nothing is added back (ac-c99fa667)', () => {
		const idle_free_mb = EIGHTEEN_GB_MB - 1

		expect(budget_mb(EIGHTEEN_GB_MB, FREE_MB, 0)).toBe(FREE_MB)
		expect(budget_mb(EIGHTEEN_GB_MB, idle_free_mb, 0)).toBe(idle_free_mb)
		expect(budget_mb(EIGHTEEN_GB_MB, idle_free_mb, ESLINT_MB)).toBe(idle_free_mb)
	})

	it('leaves a 16GB machine room for one gate’s checks side by side (ac-84699112)', () => {
		const side_by_side_mb = 13_150

		expect(budget_mb(SIXTEEN_GB_MB, AVAILABLE_MB, side_by_side_mb)).toBeGreaterThanOrEqual(
			side_by_side_mb,
		)
	})

	it('keeps nothing back when the total or the free memory is unread (ac-b6e7c0c8)', () => {
		const ledger = { cores: 0, memory_mb: ESLINT_MB }
		const unread_free = { ...UNREAD, total_mb: EIGHTEEN_GB_MB }

		expect(budget_mb(undefined, FREE_MB, ESLINT_MB)).toBe(FREE_MB + ESLINT_MB)
		expect(machine_capacity.machine_budget(CORES, unread_free, ledger).memory_mb).toBe(Infinity)
	})
})

// joshuafolkken/kit#4361: lanes took the 11-core machine to a load average of 25–34 while the first
// waiter ignored outside load. A run queue past twice the cores beyond the ledger now holds it too.
describe('machine_capacity.machine_budget — a run queue past twice the cores', () => {
	const cap = CORES * 2

	function overloaded(run_queue: number | undefined): boolean | undefined {
		const reading = { busy_cores: CORES, available_mb: undefined, run_queue }

		return machine_capacity.machine_budget(CORES, reading, {
			cores: LEDGER_CORES,
			memory_mb: 0,
		}).is_overloaded
	}

	it('is overloaded once the queue beyond the ledger passes twice the cores', () => {
		expect(overloaded(LEDGER_CORES + cap + 1)).toBe(true)
	})

	it('is not overloaded at exactly twice the cores beyond the ledger', () => {
		expect(overloaded(LEDGER_CORES + cap)).toBe(false)
	})

	it('is not overloaded when the queue could not be read', () => {
		expect(overloaded(undefined)).toBe(false)
	})
})

// joshuafolkken/kit#4238: 10 cores reserved and all 11 busy read as no excess under the old two-core
// baseline, so the next claim was admitted onto a saturated CPU.
describe('machine_capacity.machine_budget — a CPU busier than the ledger declares', () => {
	it('leaves no room past the ledger when every core is busy', () => {
		const ledger_cores = 10
		const reading = { busy_cores: CORES, available_mb: undefined }
		const budget = machine_capacity.machine_budget(CORES, reading, {
			cores: ledger_cores,
			memory_mb: 0,
		})

		expect(budget).toMatchObject({ cores: ledger_cores, busy_excess: 1 })
	})

	it('is never below zero when outside load passes the core count', () => {
		const reading = { busy_cores: CORES + LEDGER_CORES, available_mb: undefined }

		expect(machine_capacity.machine_budget(CORES, reading, NO_LEDGER).cores).toBe(0)
	})
})

describe('machine_capacity.busy_cores_between', () => {
	it('scales the busy share of the window to cores', () => {
		const before = { busy: 0, total: 0 }
		const after = { busy: 50, total: 100 }
		const half = 0.5

		expect(machine_capacity.busy_cores_between(before, after, CORES)).toBe(CORES * half)
	})

	it('answers undefined for a window with no elapsed CPU time', () => {
		const times = { busy: 1, total: 1 }

		expect(machine_capacity.busy_cores_between(times, times, CORES)).toBeUndefined()
	})
})

// joshuafolkken/kit#3452: the verdict Activity Monitor colors its memory pressure graph by.
describe('machine_capacity memory pressure', () => {
	it('reads the kernel memory pressure verdict', () => {
		const warning = 2
		const output = `${DARWIN_SYSCTL}\nkern.memorystatus_vm_pressure_level: ${String(warning)}`

		expect(machine_capacity.parse_darwin_memory(output, EIGHTEEN_GB).pressure_level).toBe(warning)
	})
})

describe('machine_capacity memory readers', () => {
	// joshuafolkken/kit#3450: one `sysctl` carries the pressure level and the swap counters.
	it('reads the macOS pressure level and the pages swapped from one sysctl output', () => {
		const level = 58
		const total_mb = EIGHTEEN_GB / (1024 * 1024)
		const reading = machine_capacity.parse_darwin_memory(DARWIN_SYSCTL, EIGHTEEN_GB)

		expect(reading.available_mb).toBeCloseTo((total_mb * level) / 100)
		expect(reading.swapped_mb).toBe(3)
		expect(reading.compressed_mb).toBe(5)
	})

	it('leaves a figure unread when its sysctl name is missing', () => {
		const level_only = machine_capacity.parse_darwin_memory(DARWIN_LEVEL, EIGHTEEN_GB)

		expect(level_only.swapped_mb).toBeUndefined()
		expect(level_only.pressure_level).toBeUndefined()
		expect(machine_capacity.parse_darwin_memory('', EIGHTEEN_GB)).toStrictEqual({
			available_mb: undefined,
			swapped_mb: undefined,
			pressure_level: undefined,
			compressed_mb: undefined,
		})
	})

	it('reads the pages swapped from /proc/vmstat in MB', () => {
		const vmstat = 'nr_free_pages 10\npswpin 256\npswpout 512\n'

		expect(machine_capacity.parse_linux_swapped(vmstat, PAGE_BYTES)).toBe(3)
		expect(machine_capacity.parse_linux_swapped('pswpin 256\n', PAGE_BYTES)).toBeUndefined()
	})

	it('reads MemAvailable from /proc/meminfo in MB', () => {
		const meminfo = 'MemTotal:       16384000 kB\nMemAvailable:    4096000 kB\n'

		expect(machine_capacity.parse_linux_available(meminfo)).toBe(4000)
	})

	it('answers undefined when MemAvailable is absent', () => {
		expect(machine_capacity.parse_linux_available('MemTotal: 1 kB\n')).toBeUndefined()
	})
})

// joshuafolkken/kit#3593: `run:board` and `lane:stats` read the swap counter's difference from one place.
describe('machine_capacity.swapped_between', () => {
	it('answers what the counter gained between two readings', () => {
		expect(machine_capacity.swapped_between(AVAILABLE_MB, AVAILABLE_MB + 1)).toBe(1)
	})

	it('reads a counter that went back as nothing swapped', () => {
		expect(machine_capacity.swapped_between(AVAILABLE_MB, 0)).toBe(0)
	})

	it('answers undefined when either reading is unread', () => {
		expect(machine_capacity.swapped_between(undefined, 1)).toBeUndefined()
		expect(machine_capacity.swapped_between(1, undefined)).toBeUndefined()
	})
})

// joshuafolkken/kit#3943: compressible pages must not count as free while the compressor churns,
// or reservations admit more work into memory pressure.
const NORMAL = 1
const WARNING = 2
const SWAPPED_MB = 100
const COMPRESSED_MB = 300
const CALM: MemoryReading = {
	available_mb: AVAILABLE_MB,
	swapped_mb: SWAPPED_MB,
	pressure_level: NORMAL,
	compressed_mb: COMPRESSED_MB,
}
const HEAVY_MB = 2000

function claim(key: string, claimed_at: number, admitted_at?: number): LedgerEntry {
	return { key, reservation: { weight: 1, memory_mb: HEAVY_MB, claimed_at, admitted_at } }
}

// `first` is running and in the reading, so the budget adds its memory back.
function admits_second_claim(after: MemoryReading): boolean {
	const available_mb = machine_capacity.pressured_available(after)
	const reading = { busy_cores: 0, available_mb }
	const ledger = { cores: 1, memory_mb: HEAVY_MB }
	const budget = machine_capacity.machine_budget(CORES, reading, ledger)

	return core_admission.is_admitted('second', [claim('first', 0, 0), claim('second', 1)], budget)
}

// Cumulative swap and compression counters alone do not establish current pressure (#4313).
describe('machine_capacity.pressured_available — counters without a rate set no limit', () => {
	it('answers the available memory when nothing is under pressure', () => {
		expect(machine_capacity.pressured_available(CALM)).toBe(AVAILABLE_MB)
	})

	it('answers the available memory while swap traffic passes the threshold', () => {
		const after = { ...CALM, swapped_mb: SWAPPED_MB + machine_capacity.SWAP_PRESSURE_MB + 1 }

		expect(machine_capacity.pressured_available(after)).toBe(AVAILABLE_MB)
	})

	it('answers the available memory while compressor traffic passes the threshold', () => {
		const compressed_mb = COMPRESSED_MB + machine_capacity.COMPRESSION_PRESSURE_MB + 1

		expect(machine_capacity.pressured_available({ ...CALM, compressed_mb })).toBe(AVAILABLE_MB)
	})

	it('admits a claim under swap traffic when the free memory holds what it declares', () => {
		const swapping = { ...CALM, swapped_mb: SWAPPED_MB + machine_capacity.SWAP_PRESSURE_MB + 1 }

		expect(admits_second_claim(swapping)).toBe(true)
	})

	it('holds a claim back when the free memory falls short of what it declares', () => {
		expect(admits_second_claim({ ...CALM, available_mb: HEAVY_MB - 1 })).toBe(false)
	})

	it('leaves memory that could not be read unread, so it sets no limit', () => {
		const unread = { available_mb: undefined, swapped_mb: undefined, pressure_level: undefined }

		expect(machine_capacity.pressured_available(unread)).toBeUndefined()
	})
})

describe('machine_capacity.pressured_available — measured swap traffic', () => {
	it('holds only above the threshold and resumes when the counter stops advancing', () => {
		const at_limit = { ...CALM, swapped_mb: SWAPPED_MB + machine_capacity.SWAP_PRESSURE_MB }
		const over_limit = { ...at_limit, swapped_mb: at_limit.swapped_mb + 1 }

		expect(machine_capacity.pressured_available(at_limit, CALM)).toBe(AVAILABLE_MB)
		expect(machine_capacity.pressured_available(over_limit, CALM)).toBe(0)
		expect(machine_capacity.pressured_available(over_limit, over_limit)).toBe(AVAILABLE_MB)
	})
})

describe('machine_capacity.pressured_available — the kernel verdict', () => {
	const CRITICAL = { ...CALM, pressure_level: machine_capacity.PRESSURE_HOLD }

	it('answers no free memory while the kernel reports critical pressure', () => {
		expect(machine_capacity.pressured_available(CRITICAL)).toBe(0)
	})

	// joshuafolkken/kit#4199: macOS keeps the warning long after the pressure passed.
	it('answers the available memory under the kernel warning alone', () => {
		const after = { ...CALM, pressure_level: WARNING }

		expect(machine_capacity.pressured_available(after)).toBe(AVAILABLE_MB)
	})

	it('holds a heavy claim back under pressure and admits it when there is none', () => {
		expect(admits_second_claim(CRITICAL)).toBe(false)
		expect(admits_second_claim(CALM)).toBe(true)
	})
})

const SWAPOUTS_TOTAL = 512
const MACHINE_MODULE = './machine-capacity'
const BYTES_PER_MB = 1_048_576
// One megabyte past the threshold, in pages, swapped out during the window.
const SWAPPED_PAGES = ((machine_capacity.SWAP_PRESSURE_MB + 1) * BYTES_PER_MB) / PAGE_BYTES
const SWAPPING_SYSCTL = DARWIN_SYSCTL.replace(
	`swapouts_total: ${String(SWAPOUTS_TOTAL)}`,
	() => `swapouts_total: ${String(SWAPOUTS_TOTAL + SWAPPED_PAGES)}`,
)

// The real `read_machine` — the machine guard replaces it in every worker — with a sysctl whose swap
// counter advances while the window is waited out.
async function read_swapping_machine(): Promise<MachineReading> {
	const actual = await vi.importActual<{ machine_capacity: typeof machine_capacity }>(
		MACHINE_MODULE,
	)

	vi.spyOn(process, 'platform', 'get').mockReturnValue('darwin')
	hanging_execa.answer_with('sysctl', DARWIN_SYSCTL)

	return await actual.machine_capacity.read_machine(async () => {
		hanging_execa.answer_with('sysctl', SWAPPING_SYSCTL)
		await Promise.resolve()
	})
}

describe('machine_capacity.read_machine — memory read at both ends of the window', () => {
	it('holds new memory claims when swap passes the threshold despite free memory', async () => {
		const reading = await read_swapping_machine()

		expect(reading.memory_pressured).toBe(true)
		expect(reading.available_mb).toBe(0)
		expect(reading.memory_supported).toBe(true)
		expect(reading.total_mb).toBeGreaterThan(0)
	})

	// joshuafolkken/kit#4361: the run queue is read on the host, and never under a CPU quota.
	it('reads the run queue exactly where the host CPU times are this process', async () => {
		const reading = await read_swapping_machine()
		const is_host = cpus().length > 0 && cpus().length === availableParallelism()
		const expected = is_host ? 'number' : 'undefined'

		expect(typeof reading.run_queue).toBe(expected)
	})
})

describe('machine_capacity.read_machine — support and failed measurement', () => {
	it.each(['darwin', 'win32'] as const)('marks unread memory on %s', async (platform) => {
		const actual = await vi.importActual<{ machine_capacity: typeof machine_capacity }>(
			MACHINE_MODULE,
		)

		vi.spyOn(process, 'platform', 'get').mockReturnValue(platform)
		hanging_execa.answer_with('sysctl', '')
		const reading = await actual.machine_capacity.read_machine(async () => await undefined)

		expect(reading.available_mb).toBeUndefined()
		expect(reading.memory_supported).toBe(platform === 'darwin')
	})
})
