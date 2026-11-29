import { run_board_labels, type Paint } from './run-board-labels'

// The machine line of `run:board` as it is drawn from gauges already read (`run-board-machine.ts`
// reads them), so a board drawn where it is watched (joshuafolkken/kit#9182) draws it without the
// machine sampler.
//
// **Each gauge is green, yellow or red**, the three Activity Monitor draws. 🧠 takes its color from
// the kernel's pressure verdict, as Activity Monitor does, and from its thresholds only where no
// verdict was read; 💾 takes no color until it swaps. The three are `GAUGE_SHADES`, so no terminal
// palette draws them blue or orange.

const { GAUGE_SHADES, HEADER_ICONS, bar_of, painted } = run_board_labels
const PERCENT = 100
const PERCENT_WIDTH = '100%'.length
// Each gauge's bar, half the board's other gauges: the header's first line also holds the clocks
// (joshuafolkken/kit#8478).
const BAR_WIDTH = 5
// Below this a rate keeps one decimal, so `0.4M/s` is not drawn as `0M/s`.
const RATE_DECIMAL_BELOW = 10
// The header's gap between its parts, the gauges' as well.
const GAP = '  '

// Where each gauge is full and where it turns yellow and red. **Provisional, not yet measured**: to
// be tuned against a heavy run's readings.
const CPU_YELLOW = 70
const CPU_RED = 90
const MEMORY_YELLOW = 70
const MEMORY_RED = 85
const SWAP_FULL_MB_PER_S = 20
const SWAP_YELLOW_MB_PER_S = 1
const SWAP_RED_MB_PER_S = 10

type Alert = 'normal' | 'yellow' | 'red'

// `kern.memorystatus_vm_pressure_level`'s verdicts.
const PRESSURE_NORMAL = 1
const PRESSURE_WARNING = 2
const PRESSURE_CRITICAL = 4
const PRESSURE_ALERTS: ReadonlyMap<number, Alert> = new Map([
	[PRESSURE_NORMAL, 'normal'],
	[PRESSURE_WARNING, 'yellow'],
	[PRESSURE_CRITICAL, 'red'],
])

interface MachineGauges {
	cpu_percent: number | undefined
	memory_percent: number | undefined
	swap_mb_per_s: number | undefined
	memory_pressure: number | undefined
}

interface GaugeSpec {
	icon: string
	// The done part's color below the yellow threshold; `undefined` leaves it the terminal's own.
	normal: Paint | undefined
	full: number
	yellow: number
	red: number
	format: (value: number) => string
}

function percent_text(value: number): string {
	return `${String(Math.round(value))}%`.padStart(PERCENT_WIDTH)
}

function rate_text(value: number): string {
	const figure = value < RATE_DECIMAL_BELOW ? value.toFixed(1) : String(Math.round(value))

	return `${figure}M/s`
}

const SPECS = {
	cpu: {
		icon: HEADER_ICONS.cpu,
		normal: GAUGE_SHADES.normal,
		full: PERCENT,
		yellow: CPU_YELLOW,
		red: CPU_RED,
		format: percent_text,
	},
	memory: {
		icon: HEADER_ICONS.memory,
		normal: GAUGE_SHADES.normal,
		full: PERCENT,
		yellow: MEMORY_YELLOW,
		red: MEMORY_RED,
		format: percent_text,
	},
	swap: {
		icon: HEADER_ICONS.swap,
		normal: undefined,
		full: SWAP_FULL_MB_PER_S,
		yellow: SWAP_YELLOW_MB_PER_S,
		red: SWAP_RED_MB_PER_S,
		format: rate_text,
	},
} as const satisfies Readonly<Record<string, GaugeSpec>>

function threshold_alert(value: number, spec: Pick<GaugeSpec, 'red' | 'yellow'>): Alert {
	if (value >= spec.red) return 'red'

	return value >= spec.yellow ? 'yellow' : 'normal'
}

// A pressure verdict the kernel gave decides the color; an unread or unknown one falls to the thresholds.
function alert_of(spec: GaugeSpec, value: number, pressure: number | undefined): Alert {
	const verdict = pressure === undefined ? undefined : PRESSURE_ALERTS.get(pressure)

	return verdict ?? threshold_alert(value, spec)
}

// One gauge's reading: its value and the kernel's pressure verdict where the gauge takes one.
interface Reading {
	value: number | undefined
	pressure?: number | undefined
}

// Icon, figure, then bar: the figure is what a person reads. The bar stops full past `spec.full`; the
// figure still says how far past, and takes the warning colors only, so a quiet machine's figures stay
// the terminal's own.
function gauge(spec: GaugeSpec, reading: Reading): string | undefined {
	const { value } = reading

	if (value === undefined) return undefined

	const alert = alert_of(spec, value, reading.pressure)
	const warning = alert === 'normal' ? undefined : GAUGE_SHADES[alert]
	const bar = bar_of(value, spec.full, BAR_WIDTH, warning ?? spec.normal)

	return `${spec.icon} ${painted(warning, spec.format(value))} ${bar}`
}

// joshuafolkken/kit#9182: a percent gauge as it crosses the wire, cut to a tenth. Every step the line
// draws — the figure's whole percent rounded at its half, the colors' thresholds, the bar's fifths —
// falls on a tenth, so a figure cut down to one draws the same; `round` would not (57.49999999999999
// rounds to 57.5 and draws 58%). Swap's rate is carried whole: its figure keeps a decimal below 10.
const PERCENT_TENTHS = 10

function tenth(value: number | undefined): number | undefined {
	return value === undefined ? undefined : Math.trunc(value * PERCENT_TENTHS) / PERCENT_TENTHS
}

function carried(gauges: MachineGauges | undefined): MachineGauges | undefined {
	if (gauges === undefined) return undefined

	return {
		...gauges,
		cpu_percent: tenth(gauges.cpu_percent),
		memory_percent: tenth(gauges.memory_percent),
	}
}

// `undefined` when not one gauge could be read, so the header draws no line at all.
function line_of(gauges: MachineGauges | undefined): string | undefined {
	if (gauges === undefined) return undefined

	const parts = [
		gauge(SPECS.cpu, { value: gauges.cpu_percent }),
		gauge(SPECS.memory, { value: gauges.memory_percent, pressure: gauges.memory_pressure }),
		gauge(SPECS.swap, { value: gauges.swap_mb_per_s }),
	].filter((part) => part !== undefined)

	return parts.length === 0 ? undefined : parts.join(GAP)
}

const run_board_machine_line = {
	CPU_YELLOW,
	GAP,
	MEMORY_RED,
	MEMORY_YELLOW,
	PERCENT,
	SWAP_RED_MB_PER_S,
	SWAP_YELLOW_MB_PER_S,
	carried,
	line_of,
	percent_text,
	rate_text,
}

export { run_board_machine_line }
export type { Alert, MachineGauges }
