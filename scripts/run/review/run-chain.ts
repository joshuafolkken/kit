import { derive_check } from '#scripts/document/derive-check'
import { gate_labels } from '#scripts/gate/gate-labels'
import { josh_command, type JoshResult } from '#scripts/josh/josh-run'
import { lane_implement_signals_record } from '#scripts/lane/lane-implement-signals-record'
import type {
	ChainRefusal,
	ChainStageEntry,
	ChainStageLedgerRecord,
	ChainStageResult,
} from '#scripts/lane/lane-ledger-schema-ship'
import { lane_ledger_write_chain_stage } from '#scripts/lane/lane-ledger-write-chain-stage'
import { lane_phase, type ChainPhase } from '#scripts/lane/lane-phase'
import { run_ship_pre_detach } from '#scripts/run/ship/run-ship-pre-detach'
import { test_related_caller } from '#scripts/test/test-related-caller'
import { time_format } from '#scripts/time-runtime/time-format'
import { run_chain_reuse } from './run-chain-reuse'
import { run_review } from './run-review'

// The stage runner behind `josh run:chain` (joshuafolkken/kit#5630): the main line's chain up to the
// review in one call, not one model round trip per command. Each stage runs as its own `josh` command,
// so its report and exit code stay that command's own rather than a second wording of them. The run
// stops after the first group with a stage that exits non-zero and prints every stop of that group with
// the action after each, so one run names what a one-at-a-time run took a rerun each to. `run:cut <N>`
// is never a stage — it is issued alone (`chain-rule.md` → "Run the review-to-merge chain").
//
// The review stages are kept apart from `main:merge` so a lane child, which merges main in ship's sync
// (and, relaunched behind `origin/main`, in `run:entry`'s, joshuafolkken/kit#9323), runs the same list without it (joshuafolkken/kit#5625), and the half after the review is a second
// list over the same runner (joshuafolkken/kit#5735).

const SUCCESS_EXIT_CODE = 0
const RUN_CHAIN = 'run:chain'
const COMMAND = `pnpm josh ${RUN_CHAIN}`
const MAIN_MERGE = 'main:merge'
const SELFCHECK = 'review:selfcheck'
const CHECK_RELATED = 'check:related'
const ACCEPTANCE_CHECK = 'acceptance:check'
const PREFLIGHT_CHECK = 'preflight:check'
const EXPORTS_UNUSED = 'exports:unused'
const GUARD_TESTS = gate_labels.GUARD_TESTS_LABEL
const RUN_REVIEW = 'run:review'
const [DERIVE_CHECK = ''] = derive_check.DERIVE_CHECK_ARGV

type NextAction = (issue: string) => string

// The refusal's own destination, never a rerun of the stage it refused (joshuafolkken/kit#9339).
const HANDOVER_NEXT = `hand over to \`pnpm josh ship --detach --review "<title> #<N>"\` — round 2 is the ship's, and \`run:review\` stays closed (\`chain-rule.md\` step 0)`

// A notice a stage that exited 0 still stops on, with the action after it, read after the stage ends
// for the issue the run is on; `undefined` lets the run go on. `refusal` names a procedural stop's
// kind for the ledger line (joshuafolkken/kit#7926).
interface HoldStop {
	notice: string
	next: NextAction
	refusal?: ChainRefusal
}

type StageHold = (issue: string) => Promise<HoldStop | undefined>

interface ChainStage {
	name: string
	argv: ReadonlyArray<string>
	// The action after a stop here, for the issue the run is on.
	next: NextAction
	// The action after a stop that is a lane child's handover to the ship (`HANDOVER_EXIT_CODE`), where
	// a rerun of this stage cannot pass (joshuafolkken/kit#9339).
	handed_over?: NextAction
	hold?: StageHold
	// The concurrent group the stage runs in, beside the adjacent stages naming the same one: none of
	// them reads what another writes (joshuafolkken/kit#9140).
	concurrent?: string
	// The board phase the run marks as it reaches this stage (joshuafolkken/kit#9422).
	phase?: ChainPhase
}

interface ChainStop {
	stage: ChainStage
	code: number
	next: NextAction
	notice?: string
	refusal?: ChainRefusal
}

// A run's stop, absent when every stage ran — the first of `stops`, every stage of the stopped group
// that stopped, in stage order — and each stage it ran with its start and length.
interface ChainRun {
	stop?: ChainStop
	stops: ReadonlyArray<ChainStop>
	stages: ReadonlyArray<ChainStageEntry>
}

interface TimedStage {
	entry: ChainStageEntry
	stop: ChainStop | undefined
}

type StageRunner = (argv: ReadonlyArray<string>) => Promise<JoshResult>
type Print = (text: string) => void
type StageRow = Omit<ChainStageLedgerRecord, 'issue'>

// A stage as a report names it: a planned stage by name, a stage that ran with its elapsed time too.
interface NamedStage {
	readonly name: string
	readonly elapsed_ms?: number
}

type Groups = ReadonlyArray<ReadonlyArray<ChainStage>>

// What a run writes beside its stages: a `chain-stage` ledger line per stage and the board phase each
// group reaches. `run:chain` keeps both for its issue; `wip:finish`, which has no issue, keeps neither.
interface RunTrace {
	record_stage: (issue: string, row: StageRow) => Promise<void>
	mark_reached: (groups: Groups, index: number, issue: string) => Promise<void>
}

interface StageIo {
	print: Print
	run: StageRunner
	trace: RunTrace
}

// `mode` is the flags that chose the list (`--join` for the half after the review).
function rerun(issue: string, from?: string, mode: ReadonlyArray<string> = []): string {
	const resume = from === undefined ? [] : ['--from', from]

	return `then rerun \`${[COMMAND, issue, ...mode, ...resume].join(' ')}\``
}

// `main:merge` prints no split notice: size is judged before implementation (joshuafolkken/kit#7009),
// so the chain goes on to the review stages without a split child (joshuafolkken/kit#6602).
const MERGE_STAGE: ChainStage = {
	name: MAIN_MERGE,
	argv: [MAIN_MERGE],
	next: (issue) =>
		`settle what \`${MAIN_MERGE}\` refused (\`chain-rule.md\` → "Orchestration facts single-sourced here"), ${rerun(issue)}`,
}

// A hand edit to a generated page stops here, before the review, rather than at the ship's pre-detach,
// which runs the same check (joshuafolkken/kit#7728). Kit alone derives pages from its command map.
const DERIVE_CHECK_STAGE: ChainStage = {
	name: DERIVE_CHECK,
	argv: derive_check.DERIVE_CHECK_ARGV,
	next: (issue) =>
		`move each named page's hand edit into its source, run \`${derive_check.DERIVE_COMMAND}\`, ${rerun(issue, DERIVE_CHECK)}`,
}

// The group `check:related` leads. The paperwork stages join it: they read the Issue, the ship body
// draft, the lane plan and the branch's changed paths, none of which `check:related` writes (its lint
// fix edits the changed files' content, its metrics record is no code file), so a run names their
// stops beside its own.
const CHECK_GROUP = CHECK_RELATED
const PRE_DETACH_GROUP = 'pre-detach'

// Ship's acceptance-map refusal asked of the draft before the review, so a criterion with no row stops
// here rather than at ship's preflight (joshuafolkken/kit#7727). It reads only the Issue and the draft,
// so it runs alone first, before the self-check and `check:related` spend their time
// (joshuafolkken/kit#9977).
const ACCEPTANCE_STAGE: ChainStage = {
	name: ACCEPTANCE_CHECK,
	argv: [ACCEPTANCE_CHECK],
	next: (issue) =>
		`write a row for each criterion it names in the ship body draft's \`## 受け入れ条件の対応\`, ${rerun(issue, ACCEPTANCE_CHECK)}`,
}

// Ship's preflight judgments that need no PR, asked through the ship's own calls before the review, so
// a classification, removed-tests or unplanned refusal stops here, named by its kind
// (joshuafolkken/kit#7773). Missing live evidence is only a notice here: the ship and `followup`
// refuse it. The type check, `cspell:dot` and the scoped pair are `check:related`'s.
const PREFLIGHT_STAGE: ChainStage = {
	name: PREFLIGHT_CHECK,
	argv: [PREFLIGHT_CHECK],
	next: (issue) =>
		`settle each named precondition as ship's preflight would (an \`unplanned\` file: widen \`lane:plan\` or revert it), ${rerun(issue, PREFLIGHT_CHECK)}`,
	concurrent: CHECK_GROUP,
}

// The pre-detach checks `check:related` does not run: `exports:unused` and the guard tests, with the
// ship's own argv (`run-ship-pre-detach.ts`), so they stop here rather than at the pre-detach. Both
// only read the tree, so they run together as the pre-detach runs them; each child's core-budget claim
// keeps the pair inside the budget.
function pre_detach_stages(): ReadonlyArray<ChainStage> {
	return [
		{
			name: EXPORTS_UNUSED,
			argv: run_ship_pre_detach.exports_argv(),
			next: (issue) => `fix each unused export it names, ${rerun(issue, EXPORTS_UNUSED)}`,
			concurrent: PRE_DETACH_GROUP,
		},
		{
			name: GUARD_TESTS,
			argv: run_ship_pre_detach.guard_test_argv(process.cwd()),
			next: (issue) => `fix the red guard test, ${rerun(issue, GUARD_TESTS)}`,
			concurrent: PRE_DETACH_GROUP,
		},
	]
}

const SELFCHECK_STAGE: ChainStage = {
	name: SELFCHECK,
	argv: [SELFCHECK],
	next: (issue) =>
		`fix each hit (\`prompts/review.md\` → "Before round 1 — the implementer's self-check"), ${rerun(issue)}; on a hit that is no defect, ${rerun(issue, CHECK_RELATED)}`,
}

// `review_args` — `--unpinned-ok "<reason>"` and `--accept-metrics "<reason>"` as given — goes to
// `run:review` alone; empty when absent.
function run_review_stage(review_args: ReadonlyArray<string>): ChainStage {
	return {
		name: RUN_REVIEW,
		argv: [RUN_REVIEW, ...review_args],
		next: (issue) =>
			`settle what \`${RUN_REVIEW}\` refused (only where it refused a metrics growth: add \`--accept-metrics "<why>"\`), ${rerun(issue, RUN_REVIEW)}`,
		handed_over: () => HANDOVER_NEXT,
		phase: 'review',
	}
}

// `check:related` leads the group the preflight stage joins, so its `--from` rerun (the self-check's
// resume past a hit that is no defect) still asks it.
const CHECK_RELATED_STAGE: ChainStage = {
	name: CHECK_RELATED,
	argv: [CHECK_RELATED],
	next: (issue) => `fix the red check, ${rerun(issue, CHECK_RELATED)}`,
	concurrent: CHECK_GROUP,
}

// `is_kit` adds the generated-page check. The stages before `run:review` are the gate, which
// `run:review` leaves for the review. The generated-page check and the pre-detach pair read what
// `check:related`'s lint fix writes, so they run after its group.
function review_stages(
	review_args: ReadonlyArray<string>,
	is_kit: boolean,
): ReadonlyArray<ChainStage> {
	const stages: ReadonlyArray<ChainStage> = [
		ACCEPTANCE_STAGE,
		SELFCHECK_STAGE,
		CHECK_RELATED_STAGE,
		PREFLIGHT_STAGE,
		...(is_kit ? [DERIVE_CHECK_STAGE] : []),
		...pre_detach_stages(),
		run_review_stage(review_args),
	]

	return stages.map((stage) => ({ phase: 'gate', ...stage }))
}

function main_line_stages(
	review_args: ReadonlyArray<string>,
	is_kit: boolean,
): ReadonlyArray<ChainStage> {
	return [MERGE_STAGE, ...review_stages(review_args, is_kit)]
}

// The stages from `from` on; `undefined` when no stage has that name.
function stages_from(
	stages: ReadonlyArray<ChainStage>,
	from: string | undefined,
): ReadonlyArray<ChainStage> | undefined {
	if (from === undefined) return stages
	const index = stages.findIndex((stage) => stage.name === from)

	return index === -1 ? undefined : stages.slice(index)
}

// The stage names its command to a `test:related` it starts, for the ledger row
// (joshuafolkken/kit#7965) — `caller` and the command alone, not its arguments.
function josh_runner(caller: string): StageRunner {
	return async (argv) => {
		const [command = ''] = argv
		const environment = test_related_caller.environment(`${caller} ${command}`)

		return await josh_command.josh_run(argv, { should_forward_stderr: true, environment })
	}
}

async function held(stage: ChainStage, issue: string): Promise<ChainStop | undefined> {
	if (stage.hold === undefined) return undefined
	const stop = await stage.hold(issue)

	return stop === undefined ? undefined : { stage, code: SUCCESS_EXIT_CODE, ...stop }
}

function stop_next(stage: ChainStage, code: number): NextAction {
	const is_handover = code === run_review.HANDOVER_EXIT_CODE

	return is_handover && stage.handed_over !== undefined ? stage.handed_over : stage.next
}

// The stage's stdout is printed as it ends; stderr is forwarded as it is written. A stage with no argv
// runs no command: its hold is the check.
async function run_stage(
	stage: ChainStage,
	issue: string,
	print: Print,
	run: StageRunner,
): Promise<ChainStop | undefined> {
	if (stage.argv.length === 0) return await held(stage, issue)
	const result = await run(stage.argv)

	if (result.out !== '') print(result.out)

	if (result.code !== SUCCESS_EXIT_CODE) {
		return { stage, code: result.code, next: stop_next(stage, result.code) }
	}

	return await held(stage, issue)
}

// A stage whose wait was cut at the chunk with its work still running is `pending`, not a stop
// (joshuafolkken/kit#8705).
function stage_result(stop: ChainStop | undefined): ChainStageResult {
	if (stop === undefined) return 'passed'

	return stop.code === run_review.PENDING_EXIT_CODE ? 'pending' : 'stopped'
}

// One stage run and timed from its start through its hold, its `chain-stage` ledger line appended as it
// ends, so a run killed or stopped part way still leaves the stages it finished (joshuafolkken/kit#8286).
async function timed_stage(stage: ChainStage, issue: string, io: StageIo): Promise<TimedStage> {
	const started_ms = Date.now()
	const stop = await run_stage(stage, issue, io.print, io.run)
	const ended_ms = Date.now()
	const entry = {
		name: stage.name,
		at: new Date(started_ms).toISOString(),
		elapsed_ms: ended_ms - started_ms,
	}
	const result = stage_result(stop)
	// Dated at its end, as it is appended, so a long stage never stops the ledger tail's backward scan.
	const at = new Date(ended_ms).toISOString()

	await io.trace.record_stage(issue, { ...entry, at, result })

	return { entry, stop }
}

function joins(groups: ReadonlyArray<Array<ChainStage>>, stage: ChainStage): boolean {
	return stage.concurrent !== undefined && groups.at(-1)?.[0]?.concurrent === stage.concurrent
}

// The stages in run order: each adjacent run of stages naming one concurrent group one group, every
// other stage alone.
function stage_groups(stages: ReadonlyArray<ChainStage>): ReadonlyArray<ReadonlyArray<ChainStage>> {
	const groups: Array<Array<ChainStage>> = []

	for (const stage of stages) {
		if (joins(groups, stage)) groups.at(-1)?.push(stage)
		else groups.push([stage])
	}

	return groups
}

// A group's stages run together; their output is printed in stage order once all end, so the run reads
// as it would one stage at a time.
async function timed_group(
	group: ReadonlyArray<ChainStage>,
	issue: string,
	io: StageIo,
): Promise<ReadonlyArray<TimedStage>> {
	const ran = await Promise.all(
		group.map(async (stage) => {
			const output: Array<string> = []

			function print(text: string): void {
				output.push(text)
			}

			const timed = await timed_stage(stage, issue, { ...io, print })

			return { timed, output }
		}),
	)

	const output = ran.flatMap((each) => each.output)

	for (const text of output) io.print(text)

	return ran.map((each) => each.timed)
}

const GATE_PHASE: ChainPhase = 'gate'

function phase_of(group: ReadonlyArray<ChainStage> | undefined): ChainPhase | undefined {
	return group?.[0]?.phase
}

// The phase a group reaches, marked where it differs from the last phase an earlier group carried — a
// phase-less group between two of one phase marks nothing; a run's first phase always writes, so a
// rerun from a later stage still moves the row (joshuafolkken/kit#9422).
async function mark_reached(groups: Groups, index: number, issue: string): Promise<void> {
	const phase = phase_of(groups[index])
	const earlier = groups.slice(0, index).findLast((group) => phase_of(group) !== undefined)

	if (phase === undefined || phase === phase_of(earlier)) return
	await lane_phase.mark_phase(issue, phase)
	// A lane child reaches the gate here, never through `run:step`'s gate position, so the implement
	// signals are written here too (joshuafolkken/kit#9608); written once, the first time.
	if (phase === GATE_PHASE) await lane_implement_signals_record.record(issue)
}

// Each stage that ran, the stopped ones included, so the run's `chain` line shows where a long run
// spent its time (joshuafolkken/kit#7736). A group's stops are every stage of it that stopped, in stage
// order, so one run names them all; its first is the stop a one-at-a-time run would report.
async function run_traced(
	stages: ReadonlyArray<ChainStage>,
	issue: string,
	io: StageIo,
): Promise<ChainRun> {
	const timed: Array<ChainStageEntry> = []
	const groups = stage_groups(stages)

	for (const [index, group] of groups.entries()) {
		// eslint-disable-next-line no-await-in-loop -- each phase is marked as its group starts
		await io.trace.mark_reached(groups, index, issue)
		// eslint-disable-next-line no-await-in-loop -- each group runs on the tree the earlier ones left
		const ran = await timed_group(group, issue, io)
		const stops = ran.flatMap((stage) => (stage.stop === undefined ? [] : [stage.stop]))
		const [first_stop] = stops

		timed.push(...ran.map((stage) => stage.entry))
		if (first_stop !== undefined) return { stop: first_stop, stops, stages: timed }
	}

	return { stops: [], stages: timed }
}

async function record_stage(issue: string, row: StageRow): Promise<void> {
	await lane_ledger_write_chain_stage.record_chain_stage({ issue: Number(issue), ...row })
}

async function untraced(): Promise<void> {
	// Nothing to keep: the run has no issue.
}

const LANE_TRACE: RunTrace = { record_stage, mark_reached }
const NO_TRACE: RunTrace = { record_stage: untraced, mark_reached: untraced }

async function run_stages(
	stages: ReadonlyArray<ChainStage>,
	issue: string,
	print: Print,
	run: StageRunner = run_chain_reuse.reusing(josh_runner(RUN_CHAIN)),
): Promise<ChainRun> {
	return await run_traced(stages, issue, { print, run, trace: LANE_TRACE })
}

// The same runner for a chain with no issue (`wip:finish`): `label` stands where the issue would, in
// each stop's next action, and no ledger line or board phase is written.
async function run_untraced(
	stages: ReadonlyArray<ChainStage>,
	label: string,
	print: Print,
	run: StageRunner,
): Promise<ChainRun> {
	return await run_traced(stages, label, { print, run, trace: NO_TRACE })
}

// The reports open with the invocation as typed (`run:chain <N>`, `wip:finish <name>`), not an Issue
// citation.
function stop_named(stop: ChainStop): string {
	const why = stop.notice ?? `exit ${String(stop.code)}`

	return `${stop.stage.name} (${why})`
}

function stop_report(stop: ChainStop, issue: string, command: string = RUN_CHAIN): string {
	return `${command} ${issue} — stopped at ${stop_named(stop)}\nnext: ${stop.next(issue)}`
}

// Every stop of the stopped group in one report, each with its own next action. The first stop's rerun
// starts earliest in stage order, so it asks the others again.
function several_report(stops: ReadonlyArray<ChainStop>, issue: string, command: string): string {
	const named = stops.map((stop) => stop_named(stop)).join(', ')
	const first = stops[0]?.stage.name ?? ''

	return [
		`${command} ${issue} — stopped at ${String(stops.length)} stages: ${named}`,
		`next: settle each stop below, then take the rerun named first (${first}), which asks the others again`,
		...stops.map((stop) => `- ${stop.stage.name}: ${stop.next(issue)}`),
	].join('\n')
}

// A run's stops in one report: a lone stop reads as `stop_report` does.
function stops_report(
	stops: ReadonlyArray<ChainStop>,
	issue: string,
	command: string = RUN_CHAIN,
): string {
	const [first, ...rest] = stops

	if (first === undefined) return ''
	if (rest.length === 0) return stop_report(first, issue, command)

	return several_report(stops, issue, command)
}

// A stage's name, with its elapsed time where it ran (`main:merge 3.1 s`).
function stage_label(stage: NamedStage): string {
	if (stage.elapsed_ms === undefined) return stage.name

	return `${stage.name} ${time_format.format_seconds(stage.elapsed_ms)}`
}

function stages_line(stages: ReadonlyArray<NamedStage>): string {
	return stages.map((stage) => stage_label(stage)).join(' → ')
}

function done_report(
	stages: ReadonlyArray<NamedStage>,
	issue: string,
	command: string = RUN_CHAIN,
): string {
	return `${command} ${issue} — ran ${stages_line(stages)}`
}

const run_chain = {
	HANDOVER_NEXT,
	SUCCESS_EXIT_CODE,
	done_report,
	josh_runner,
	main_line_stages,
	rerun,
	review_stages,
	run_stages,
	run_untraced,
	stages_from,
	stages_line,
	stop_report,
	stops_report,
}

export { run_chain }
export type { ChainRun, ChainStage, ChainStop, HoldStop, StageHold, StageRunner }
