import { PROJECT_ROOT } from '#scripts/init/init-paths'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_session_broker } from '#scripts/lane/lane-session-broker'
import { cli_flags } from '#scripts/lib/cli-flags'
import { run_ship_review } from '#scripts/run/ship/run-ship-review'
import { review_attest } from './review-attest'
import { review_finding_spec } from './review-finding-spec'
import { review_level_here } from './review-level-here'
import { review_reviewed_tree } from './review-reviewed-tree'

// `josh review:record --from-slot` — record the findings a reviewer wrote with `josh review:submit`,
// not findings the parent copied out of the reviewer's reply (joshuafolkken/kit#5549). The slot is the
// one `run:review`'s brief and `review:submit` share (`review_paths(PROJECT_ROOT, slot)`). Each finding
// is recorded `fixed` unless a positional `<n>=<disposition>` gives its own, `<n>` its 1-based line in
// the findings file — except a Low, which must be given one (a Low gates nothing, so a default would
// record a dropped one as fixed, joshuafolkken/kit#9475); `review-record-cli.ts` validates the disposition as it does any positional. The
// entry calls `run` here with `review_record_cli.run`, kept out of `review-record-cli.ts`, which
// `run-ship-review.ts` imports.

const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const FROM_SLOT = '--from-slot'
const INTERACTION_FLAG = '--interaction'
const CARRIED_NOTE =
	'Nothing to record: the carried code review still stands and is already on the issue.'
const DEFAULT_DISPOSITION = 'fixed'
// The words of the one refusal an override answers, so a caller can tell it from the others.
const UNDISPOSED_MARK = 'is Low and has no disposition'
const OVERRIDE_PATTERN = /^(?<line>[1-9]\d*)=(?<disposition>\S.*)$/u
const USAGE = `Usage: josh review:record ${FROM_SLOT} --issue <N> [--interaction] [<n>=<disposition> ...]`
const OPTIONS = {
	issue: { type: 'string' },
	interaction: { type: 'boolean' },
	'from-slot': { type: 'boolean' },
} as const

interface Expansion {
	argv: ReadonlyArray<string>
	refusal?: string
}

interface Values {
	issue?: string
	interaction?: boolean
}

type Overrides = Map<number, string>
type SlotReader = (is_interaction: boolean) => string | undefined
type Recorder = (argv: ReadonlyArray<string>, now: Date) => Promise<number>

function refused(refusal: string): Expansion {
	return { argv: [], refusal }
}

function override_of(positional: string): [number, string] | undefined {
	const { line, disposition } = OVERRIDE_PATTERN.exec(positional)?.groups ?? {}

	if (line === undefined || disposition === undefined) return undefined

	return [Number(line), disposition]
}

// `undefined` once every positional is read; else the first one outside `<n>=<disposition>`.
function overrides_of(
	positionals: ReadonlyArray<string>,
	overrides: Overrides,
): string | undefined {
	for (const positional of positionals) {
		const override = override_of(positional)

		if (override === undefined) return positional

		overrides.set(...override)
	}

	return undefined
}

function slot_text(is_interaction: boolean): string | undefined {
	const { CODE, INTERACTION } = review_attest.REVIEW_SLOT
	const paths = lane_session_broker.review_paths(PROJECT_ROOT, is_interaction ? INTERACTION : CODE)

	return stamp_file.read_stamp_text(paths.findings)
}

function unmarked(line: string): string {
	const { FIXED_PREFIX } = run_ship_review

	return line.startsWith(FIXED_PREFIX) ? line.slice(FIXED_PREFIX.length) : line
}

// A Low gates nothing, so a default `fixed` would record a dropped one as fixed (joshuafolkken/kit#9475).
function is_low(line: string): boolean {
	return review_finding_spec.parse_positional(unmarked(line))?.finding.severity === 'low'
}

function undisposed_note(line: number): string {
	return `finding ${String(line)} ${UNDISPOSED_MARK}: give ${String(line)}=fixed, ${String(line)}=dropped, ${String(line)}=filed:#<N> or ${String(line)}=false-positive`
}

// The report keeps each line whole, its reason with it, so the stop log gets the reason too.
function slot_findings(text: string | undefined, overrides: Overrides): Expansion {
	const verdict = run_ship_review.read_verdict(text)

	if (verdict.kind === run_ship_review.VERDICT.INVALID) return refused(verdict.note)

	const last = Math.max(0, ...overrides.keys())

	if (last > verdict.report.length) return refused(`no finding ${String(last)} in the slot`)

	const undisposed = verdict.report.findIndex(
		(line, index) => !overrides.has(index + 1) && is_low(line),
	)

	if (undisposed !== -1) return refused(undisposed_note(undisposed + 1))

	return {
		argv: verdict.report.map(
			(line, index) => `${overrides.get(index + 1) ?? DEFAULT_DISPOSITION} ${unmarked(line)}`,
		),
	}
}

function flags_of(values: Values): ReadonlyArray<string> {
	return [
		...(values.issue === undefined ? [] : ['--issue', values.issue]),
		...(values.interaction === true ? [INTERACTION_FLAG] : []),
	]
}

function expand_parsed(
	values: Values,
	positionals: ReadonlyArray<string>,
	read: SlotReader,
): Expansion {
	const overrides: Overrides = new Map()
	const unreadable = overrides_of(positionals, overrides)

	if (unreadable !== undefined) return refused(`unreadable override: ${unreadable}\n${USAGE}`)

	const findings = slot_findings(read(values.interaction === true), overrides)

	if (findings.refusal !== undefined) return findings

	return { argv: [...flags_of(values), ...findings.argv] }
}

// An argv without `--from-slot` passes through untouched.
function expand(argv: ReadonlyArray<string>, read: SlotReader = slot_text): Expansion {
	if (!argv.includes(FROM_SLOT)) return { argv }

	const parsed = cli_flags.arguments_of(argv, OPTIONS)

	if (parsed === undefined) return refused(USAGE)

	return expand_parsed(parsed.values, parsed.positionals, read)
}

// A carried code review has no slot of its own and its round is already on the issue, so whatever the
// slot holds is another review's (joshuafolkken/kit#9284).
async function is_carried_slot(argv: ReadonlyArray<string>): Promise<boolean> {
	if (!argv.includes(FROM_SLOT) || argv.includes(INTERACTION_FLAG)) return false

	return await review_reviewed_tree.is_carried_here()
}

// Level `low` launches no reviewer, so its empty code slot records a zero-finding round.
async function is_unreviewed_low(argv: ReadonlyArray<string>): Promise<boolean> {
	if (!argv.includes(FROM_SLOT) || argv.includes(INTERACTION_FLAG)) return false

	return slot_text(false) === undefined && (await review_level_here.is_low())
}

// `josh review:record`: a refused expansion exits 1 before anything is recorded.
async function run(argv: ReadonlyArray<string>, record: Recorder): Promise<number> {
	if (await is_carried_slot(argv)) {
		console.info(CARRIED_NOTE)

		return SUCCESS_EXIT_CODE
	}

	if (await is_unreviewed_low(argv)) {
		return await record(
			argv.filter((argument) => argument !== FROM_SLOT),
			new Date(),
		)
	}

	const expansion = expand(argv)

	if (expansion.refusal === undefined) return await record(expansion.argv, new Date())

	console.error(expansion.refusal)

	return FAILURE_EXIT_CODE
}

const review_record_slot = {
	UNDISPOSED_MARK,
	expand,
	run,
	slot_text,
	unmarked,
}

export { review_record_slot }
