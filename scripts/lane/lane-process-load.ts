import { PROBE_TIMEOUT_MS } from '#scripts/lib/timeouts'
import {
	run_board_usage_rusage,
	type RusageReader,
} from '#scripts/run/board/run-board-usage-rusage'
import { execa } from 'execa'

const { load_builtin, rusage_reader } = run_board_usage_rusage

// What the machine's load is made of at one instant: every process grouped by the kind of tool it
// runs, the heaviest kinds kept with their CPU and resident size, for a `load` sample to carry.
//
// **Why a load sample needs it.** The gate's static checks and unit suite are on the core budget's
// ledger, so the load the ledger does not explain comes from somewhere else — review subagents, the
// sessions themselves, a hook's unit run, an IDE — and a load average alone cannot say which.
// joshuafolkken/kit#3874 measured load 93 with 1.6 lanes working and nothing on record to explain it.
//
// **The kind is read from the command line, not the executable name.** Every tool here is a `node`
// process, so the name says nothing; the first pattern a command line matches names its kind, in the
// order below, so `pnpm exec vitest` is `vitest` rather than `josh`. The IDE comes first: its language
// servers run out of a `typescript` or `eslint` directory, and read as `tsc` or `eslint` they would
// pass the IDE's load off as the gate's own checks — and a server the IDE starts on a plain `node`
// runtime is known only by its `.vscode/extensions/` path. `claude` is the executable or its package,
// never a `.claude/` path a session's Bash-tool shell or hook script runs through. `pnpm` is the
// command, never the `.pnpm/` store a resolved binary's path runs through.
//
// **`%cpu` is the share of one core**, so 300 is three cores busy; it is `ps`'s decaying average,
// which is what a one-minute sample beside the one-minute load average wants.
//
// **The footprint counts compressed pages; the resident set does not.** An idle `eslint_d`'s footprint in
// `top`'s MEM was thirty times its `ps` resident size (joshuafolkken/kit#7244), so each process's
// `ri_phys_footprint` is read by pid beside `ps` — one `proc_pid_rusage` call each, never a slow `top`.

const PS_ARGUMENTS = ['-A', '-o', 'pid=,rss=,%cpu=,args=']
// `ps` prints `%cpu` with the locale's decimal separator, and a `0,7` would parse as NaN.
const PS_ENVIRONMENT = { LC_ALL: 'C' }
const FIELD_SEPARATOR = /\s+/u
const KB_PER_MB = 1024
const BYTES_PER_MB = KB_PER_MB * KB_PER_MB
// Enough to name what dominates and the runner-up behind it, short enough for one ledger line a minute.
const TOP_KINDS = 5
const OTHER_KIND = 'other'
const JOSH_KIND = 'josh'
// The apps a person keeps open beside a run, matched as command-line substrings: every Chrome and VS Code
// helper runs out of its `.app` bundle, so the bundle name catches them all — and only them: Playwright's
// `Google Chrome for Testing.app` is not the person's browser.
const RESIDENT_APPS: ReadonlyArray<string> = ['Google Chrome.app', 'Visual Studio Code.app']
const RESIDENT_APPS_VARIABLE = 'JOSH_LANE_RESIDENT_APPS'
const NAME_SEPARATOR = ','

const KIND_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
	['vscode', /Visual Studio Code|Code Helper|\.vscode\/extensions\//u],
	['vitest', /vitest/u],
	// Oxlint's own process and the type-aware one it starts.
	['oxlint', /oxlint|tsgolint/u],
	['eslint', /eslint/u],
	['tsc', /\btsc\b|svelte-check|typescript/u],
	['cspell', /cspell/u],
	['prettier', /prettier/u],
	['playwright', /playwright/u],
	['chrome', /Google Chrome/u],
	['chromium', /chromium|headless_shell/iu],
	['claude', /(?:^|\/)claude(?:\s|$)|@anthropic-ai\/claude-code\//u],
	[JOSH_KIND, /josh(?:-ready)?\.[jt]s|\btsx\b|(?<!\.)\bpnpm\b/u],
	['node', /\bnode\b/u],
]
// The token right after a josh entry — `dist/josh.js`, `scripts/josh/josh.ts`, `tools/josh/josh-ready.ts`
// or `pnpm josh` — is the subcommand.
const JOSH_COMMAND = /(?:josh(?:-ready)?\.[jt]s|(?<!\.)\bpnpm\s+josh)\s+([a-z][\w:-]*)/u

// `footprint_mb` sums the processes whose footprint could be read — none off macOS or before Node's
// `node:ffi`, so the field is left out, and not another user's process, whose call is refused.
interface ProcessKind {
	kind: string
	cpu_percent: number
	rss_mb: number
	footprint_mb?: number | undefined
	count: number
}

interface ProcessSnapshot {
	processes: Array<ProcessKind>
	resident_mb?: number | undefined
}

interface LineReading {
	pid: number
	command_line: string
	cpu_percent: number
	rss_mb: number
}

type ProcessReading = Omit<ProcessKind, 'count'>

// The josh subcommand a josh process runs — `josh run:board`, `josh ship` — so a sample says which command
// holds the CPU rather than josh as a whole (joshuafolkken/kit#8170); a line with no subcommand after its
// josh entry (`pnpm install`, a bare `tsx`) stays plain `josh`.
function josh_kind(command_line: string): string {
	const command = JOSH_COMMAND.exec(command_line)?.[1]

	return command === undefined ? JOSH_KIND : `${JOSH_KIND} ${command}`
}

function kind_of(command_line: string): string {
	const kind = KIND_PATTERNS.find(([, pattern]) => pattern.test(command_line))?.[0] ?? OTHER_KIND

	return kind === JOSH_KIND ? josh_kind(command_line) : kind
}

// One line of `ps`'s listing as its command line and readings; a header or a cut-short line reads as nothing.
function line_of(line: string): LineReading | undefined {
	const [pid, rss, cpu, ...command] = line.trim().split(FIELD_SEPARATOR)
	const reading = { pid: Number(pid), cpu_percent: Number(cpu), rss_mb: Number(rss) / KB_PER_MB }

	if (command.length === 0 || Number.isNaN(reading.pid + reading.cpu_percent + reading.rss_mb)) {
		return undefined
	}

	return { command_line: command.join(' '), ...reading }
}

function footprint_mb_of(footprint: RusageReader | undefined, pid: number): number | undefined {
	const footprint_bytes = footprint?.(pid)?.footprint_bytes

	return footprint_bytes === undefined ? undefined : footprint_bytes / BYTES_PER_MB
}

function process_of(line: string, footprint: RusageReader | undefined): ProcessReading | undefined {
	const reading = line_of(line)

	if (reading === undefined) return undefined

	return {
		kind: kind_of(reading.command_line),
		cpu_percent: reading.cpu_percent,
		rss_mb: reading.rss_mb,
		footprint_mb: footprint_mb_of(footprint, reading.pid),
	}
}

// The resident apps' names: `JOSH_LANE_RESIDENT_APPS`, comma-separated, overrides the default; an empty
// value names none, so no sample records a size (joshuafolkken/kit#5690).
function resident_apps(
	value: string | undefined = process.env[RESIDENT_APPS_VARIABLE],
): ReadonlyArray<string> {
	if (value === undefined) return RESIDENT_APPS

	return value
		.split(NAME_SEPARATOR)
		.map((name) => name.trim())
		.filter((name) => name.length > 0)
}

function is_resident(
	reading: LineReading | undefined,
	names: ReadonlyArray<string>,
): reading is LineReading {
	return reading !== undefined && names.some((name) => reading.command_line.includes(name))
}

// The resident size of every process a resident app runs, summed, so `lane:stats` can set a day the apps
// were closed beside a day they were not (joshuafolkken/kit#5658); `undefined` with no names to match.
function resident_mb(listing: string, names: ReadonlyArray<string>): number | undefined {
	if (names.length === 0) return undefined

	const readings = listing.split('\n').map((line) => line_of(line))
	const resident = readings.filter((reading) => is_resident(reading, names))

	return Math.round(resident.reduce((total, reading) => total + reading.rss_mb, 0))
}

function add_total(total: ProcessKind, part: ProcessKind): void {
	total.cpu_percent += part.cpu_percent
	total.rss_mb += part.rss_mb
	total.count += part.count

	if (part.footprint_mb !== undefined) {
		total.footprint_mb = (total.footprint_mb ?? 0) + part.footprint_mb
	}
}

function add_reading(total: ProcessKind, reading: ProcessReading): void {
	add_total(total, { ...reading, count: 1 })
}

// The josh parts summed into one plain `josh` row.
function josh_total(parts: ReadonlyArray<ProcessKind>): ProcessKind {
	const total: ProcessKind = { kind: JOSH_KIND, cpu_percent: 0, rss_mb: 0, count: 0 }

	for (const part of parts) add_total(total, part)

	return total
}

function is_josh(total: ProcessKind): boolean {
	return total.kind === JOSH_KIND || total.kind.startsWith(`${JOSH_KIND} `)
}

function add_line(
	totals: Map<string, ProcessKind>,
	line: string,
	footprint: RusageReader | undefined,
): void {
	const reading = process_of(line, footprint)

	if (reading === undefined) return

	const { kind } = reading
	const total = totals.get(kind) ?? { kind, cpu_percent: 0, rss_mb: 0, count: 0 }

	add_reading(total, reading)
	totals.set(kind, total)
}

function rounded(total: ProcessKind): ProcessKind {
	const { footprint_mb, ...rest } = total
	const kind = {
		...rest,
		cpu_percent: Math.round(rest.cpu_percent),
		rss_mb: Math.round(rest.rss_mb),
	}

	return footprint_mb === undefined ? kind : { ...kind, footprint_mb: Math.round(footprint_mb) }
}

// The heaviest kinds first: by CPU, the load average's own measure, then by memory for idle kinds.
function by_weight(left: ProcessKind, right: ProcessKind): number {
	return right.cpu_percent - left.cpu_percent || right.rss_mb - left.rss_mb
}

// The josh slot's rows: its heaviest subcommands by name, the rest — and any line with no subcommand —
// folded into one plain `josh` row, so the rows still sum to josh's whole.
function josh_breakdown(parts: ReadonlyArray<ProcessKind>): Array<ProcessKind> {
	const named = parts
		.filter((part) => part.kind !== JOSH_KIND)
		.toSorted(by_weight)
		.slice(0, TOP_KINDS)
	const rest = parts.filter((part) => !named.includes(part))
	const folded = rest.length === 0 ? [] : [josh_total(rest)]

	return [...named, ...folded].map((total) => rounded(total))
}

// The top kinds are ranked with josh as one kind, so its subcommands share josh's slot rather than push
// vitest, eslint or claude out of the sample; the josh slot then expands into `josh_breakdown`'s rows.
function summarize(listing: string, footprint?: RusageReader): Array<ProcessKind> {
	const totals = new Map<string, ProcessKind>()

	for (const line of listing.split('\n')) add_line(totals, line, footprint)

	const josh = [...totals.values()].filter((total) => is_josh(total))
	const coarse = [...totals.values()].filter((total) => !is_josh(total))
	const ranked = [...coarse, ...(josh.length === 0 ? [] : [josh_total(josh)])]
		.map((total) => rounded(total))
		.toSorted(by_weight)
		.slice(0, TOP_KINDS)

	return ranked.flatMap((total) => (total.kind === JOSH_KIND ? josh_breakdown(josh) : [total]))
}

// `undefined` where `ps` did not answer, so the sample records no breakdown rather than an empty one.
async function read(
	names: ReadonlyArray<string> = resident_apps(),
	footprint: RusageReader | undefined = rusage_reader(process.platform, load_builtin),
): Promise<ProcessSnapshot | undefined> {
	try {
		const { stdout } = await execa('ps', PS_ARGUMENTS, {
			env: PS_ENVIRONMENT,
			timeout: PROBE_TIMEOUT_MS,
		})

		return { processes: summarize(stdout, footprint), resident_mb: resident_mb(stdout, names) }
	} catch {
		return undefined
	}
}

const lane_process_load = {
	RESIDENT_APPS,
	TOP_KINDS,
	kind_of,
	read,
	resident_apps,
	resident_mb,
	summarize,
}

export type { ProcessKind, ProcessSnapshot }
export { lane_process_load }
