import type { BusyRead } from '#scripts/epic/epic-busy'
import type { EpicChild } from '#scripts/epic/epic-graph'
import type { SoloSelection } from '#scripts/epic/epic-solo'
import { session_cite } from '#scripts/issue/session-cite'
import { lane_state, type LaneRecords } from '#scripts/lane/lane-state'
import { JOSH_TMP_DIRECTORY } from '#scripts/lib/josh-temporary-directory'
import { backlog_declared_text } from './backlog-declared-text'
import { backlog_human_stop_order, type Overlapping } from './backlog-human-stop-order'
import { backlog_overlap_glob } from './backlog-overlap-glob'

// Which candidates may not run side by side because their bodies declare overlapping paths.
// joshuafolkken/kit#3221 held back only a path both bodies named beside a move, split, rename or
// delete verb, on the reading that a plain overlap always merged mechanically. It did not:
// joshuafolkken/kit#3582 named `scripts/lines/effective-limit.ts`, joshuafolkken/kit#3586 named
// `scripts/lines/**`, and the two lanes met a content conflict that stopped the second ship
// (joshuafolkken/kit#3617). So any overlap now holds the later one back — the same file named by
// both, a path inside the other's directory, or a path the other's glob matches
// (`backlog-overlap-glob.ts`). A directory one segment deep (`scripts/`) is too broad to count, and an issue reference (`owner/repo#N`) is not a path. A dotted token with no
// `/` is a file only when its extension is one this repository keeps at the root — otherwise
// `session_cite.issue` or `process.env` would claim a path and serialize unrelated lanes. A document
// under `docs/` and anything under the untracked scratch directory (`.josh/tmp/`) never count.
const CODE_SPAN = /`([^`\s]+)`/gu
const LINE_SUFFIX = /:\d+(?:[-:]\d+)?$/u
const FILE_EXTENSION = /\.[a-z]\w*$/iu
// `properties`: `sonar-project.properties`, which joshuafolkken/kit#5083 and its holder both named
// and neither declared (joshuafolkken/kit#5107).
const ROOT_FILE_EXTENSION =
	/\.(?:[cm]?[jt]sx?|svelte|jsonc?|md|ya?ml|css|html|sh|toml|txt|properties)$/u
const ISSUE_MARK = '#'
const SEPARATOR = '/'
const MIN_DIRECTORY_DEPTH = 2
const DOCS_DIRECTORY = 'docs/'
const MARKDOWN = '.md'

// The paths each issue declares, by issue number. A directory ends in `/` and a glob holds a `*`;
// anything else is a file.
type Declared = ReadonlyMap<number, ReadonlySet<string>>

interface DeclaringIssue {
	number: number
	body?: string | undefined
}

// A directory or glob whose fixed part is one segment deep (`scripts/`, `scripts/**`, `*.ts`) is too
// broad to count.
function is_narrow(area: string): boolean {
	const directory = backlog_overlap_glob.directory_of(area)

	return directory.split(SEPARATOR).filter(Boolean).length >= MIN_DIRECTORY_DEPTH
}

function is_file(path: string): boolean {
	return (path.includes(SEPARATOR) ? FILE_EXTENSION : ROOT_FILE_EXTENSION).test(path)
}

// Whether a claim names one file — not a directory, and not a glob (`run-board-cli*.test.ts`) whose
// extension would read as one. A reader keeping only files filters on this (joshuafolkken/kit#8529).
function is_file_claim(path: string): boolean {
	return !backlog_overlap_glob.is_area(path)
}

function claim_of(path: string): string | undefined {
	if (backlog_overlap_glob.is_area(path)) return is_narrow(path) ? path : undefined

	return is_file(path) ? path : undefined
}

// The files and directories `tokens` claim — a body's code spans, or the paths a lane plans to edit.
function path_claims(tokens: ReadonlyArray<string>): ReadonlySet<string> {
	const paths = tokens
		.filter((token) => !token.includes(ISSUE_MARK))
		.map((token) => claim_of(token.replace(LINE_SUFFIX, '')))

	return new Set(paths.filter((path) => path !== undefined))
}

// Every backtick code span `body` writes outside its descriptive sections (`backlog-declared-text.ts`),
// path or not.
function code_spans(body: string): ReadonlyArray<string> {
	const text = backlog_declared_text.editing_text(body)

	return [...text.matchAll(CODE_SPAN)].map((match) => match[1] ?? '')
}

// The backticked files and directories `body` declares, outside its descriptive sections.
function declared_paths(body: string): ReadonlySet<string> {
	return path_claims(code_spans(body))
}

function declared_of(issues: ReadonlyArray<DeclaringIssue>): Declared {
	return new Map(issues.map((issue) => [issue.number, declared_paths(issue.body ?? '')]))
}

// The tracked files by their name — `run-board-render.ts` → every tracked path ending in it.
function by_name(files: ReadonlyArray<string>): ReadonlyMap<string, ReadonlyArray<string>> {
	const names = new Map<string, Array<string>>()

	for (const file of files) {
		const name = file.slice(file.lastIndexOf(SEPARATOR) + 1)

		names.set(name, [...(names.get(name) ?? []), file])
	}

	return names
}

function resolved_path(path: string, names: ReadonlyMap<string, ReadonlyArray<string>>): string {
	const matches = path.includes(SEPARATOR) ? [] : (names.get(path) ?? [])

	return matches.length === 1 ? (matches[0] ?? path) : path
}

// A bare file name a body writes with no directory (`run-board-render.ts`) is the one tracked file of
// that name when exactly one exists, so it meets the full path a running lane plans
// (joshuafolkken/kit#8273). A root file of that name is itself; none, or two of one name, keep the
// root-file reading above rather than serialize on a guess.
function with_resolved_names(declared: Declared, files: ReadonlyArray<string>): Declared {
	const names = by_name(files)
	const entries = [...declared].map(([number, paths]): [number, ReadonlySet<string>] => [
		number,
		new Set([...paths].map((path) => resolved_path(path, names))),
	])

	return new Map(entries)
}

function contains(outer: string, inner: string): boolean {
	return outer.endsWith(SEPARATOR) ? inner.startsWith(outer) : outer === inner
}

// A document under `docs/` — a Markdown file or a directory of them. Nearly every issue edits one
// (`docs/josh-commands-run.md`), and the lane's sync with main resolves the overlap, so holding a lane
// back for it cost a whole lane each (joshuafolkken/kit#4926). `prompts/` and `.claude/` are the rules
// themselves and still count.
function is_shared_document(path: string): boolean {
	return path.startsWith(DOCS_DIRECTORY) && (!is_file_claim(path) || path.endsWith(MARKDOWN))
}

// A path under the untracked scratch directory (`.josh/tmp/`). Git ignores it, so no lane's change
// carries it and two lanes naming it never conflict — yet the children of joshuafolkken/kit#8428
// named it in one shared acceptance line and ran one at a time (joshuafolkken/kit#8495).
function is_scratch(path: string): boolean {
	return path.startsWith(`${JOSH_TMP_DIRECTORY}${SEPARATOR}`)
}

function is_excluded(path: string): boolean {
	return is_shared_document(path) || is_scratch(path)
}

// The one comparison of two claims — a glob on either side is matched as a pattern.
function claims_meet(left: string, right: string): boolean {
	if (backlog_overlap_glob.is_glob(left)) return backlog_overlap_glob.meets(left, right)
	if (backlog_overlap_glob.is_glob(right)) return backlog_overlap_glob.meets(right, left)

	return contains(left, right) || contains(right, left)
}

function overlaps(left: string, right: string): boolean {
	if (is_excluded(left) || is_excluded(right)) return false

	return claims_meet(left, right)
}

// One candidate as its key and the paths its body declares.
interface OverlapCandidate {
	key: string
	paths: ReadonlySet<string>
}

function paths_meet(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
	return [...left].some((path) => [...right].some((other) => overlaps(path, other)))
}

// Each candidate's key mapped to the keys of the other candidates whose declared paths overlap its
// own, by the comparison `separate` holds candidates apart on — over the paths as given, so a bare
// file name `separate` would first resolve (`with_resolved_names`) meets only its own spelling here.
// Symmetric, and not transitive: A meeting B and B meeting C leaves A and C free to run together
// (joshuafolkken/kit#8571).
function overlap_neighbors(
	candidates: ReadonlyArray<OverlapCandidate>,
): ReadonlyMap<string, ReadonlySet<string>> {
	return new Map(
		candidates.map((candidate) => {
			const others = candidates.filter((other) => other.key !== candidate.key)
			const met = others.filter((other) => paths_meet(candidate.paths, other.paths))

			return [candidate.key, new Set(met.map((other) => other.key))]
		}),
	)
}

interface SeparateContext {
	read: BusyRead
	repo: string
	// The holders' lane state records, so a clash names a paused holder (joshuafolkken/kit#4270).
	lanes?: LaneRecords | undefined
	// The keys of the issues that gave their lane back; one that stops for a person keeps its slot
	// (`backlog-human-stop-order.ts`). Absent, none did.
	yielded?: ReadonlySet<string> | undefined
	// The parked issues whose lane still holds their work (`backlog-gate-scope.ts`,
	// joshuafolkken/kit#9307): they hold their paths, not a seat. Absent, none does.
	parked?: ReadonlyArray<number> | undefined
}

// The path each of `holders` declares, mapped to the issue that holds it.
function claims_of(declared: Declared, holders: ReadonlyArray<number>): Map<string, number> {
	const pairs = holders.flatMap((number) =>
		[...(declared.get(number) ?? [])].map((path): [string, number] => [path, number]),
	)

	return new Map(pairs)
}

// The issues `read` names as running — none unless it read them.
function running_numbers(read: BusyRead): Array<number> {
	return read.kind === 'busy' ? read.issues.map((issue) => issue.number) : []
}

// The running issues' claims, then the parked ones' — a path both declare names the running holder. A
// parked issue that is also a candidate claims first, so any other holder of its path names it: the
// candidate skips only its own claim (`others_claims`), never one it shadowed (joshuafolkken/kit#9766).
function held_claims(
	declared: Declared,
	context: SeparateContext,
	candidates: ReadonlyArray<EpicChild>,
): Map<string, number> {
	const numbers = new Set(candidates.map((child) => child.number))
	const parked = context.parked ?? []
	const own = parked.filter((issue) => numbers.has(issue))
	const others = parked.filter((issue) => !numbers.has(issue))

	return claims_of(declared, [...own, ...others, ...running_numbers(context.read)])
}

function paths_of(child: EpicChild, declared: Declared, repo: string): ReadonlySet<string> {
	if (child.repo !== repo) return new Set()

	return declared.get(child.number) ?? new Set()
}

interface Clash {
	path: string
	claimed: string
	holder: number
}

function clash_of(
	claims: ReadonlyMap<string, number>,
	paths: ReadonlySet<string>,
): Clash | undefined {
	const clashes = [...paths].flatMap((path) =>
		[...claims]
			.filter(([claimed]) => overlaps(claimed, path))
			.map(([claimed, holder]): Clash => ({ path, claimed, holder })),
	)

	return clashes[0]
}

// The running issues a candidate is weighed against, and the repository they are in.
interface Holding {
	holders: ReadonlyArray<number>
	repo: string
}

// The path of `paths` that one of `holders` already declares — what `lane:plan` yields on.
function path_clash(
	paths: ReadonlySet<string>,
	declared: Declared,
	holders: ReadonlyArray<number>,
): Clash | undefined {
	return clash_of(claims_of(declared, holders), paths)
}

// The path `child` declares that one of the running `holders` already declares — the clash `separate`
// withholds a candidate on, for a reader that names the running issues itself (`run:board`).
function running_clash(child: EpicChild, declared: Declared, holding: Holding): Clash | undefined {
	return path_clash(paths_of(child, declared, holding.repo), declared, holding.holders)
}

// Whether `waiting` declares a path `holder` declares — the overlap `separate` withholds it on.
function holds(declared: Declared, holder: number, waiting: number): boolean {
	return clash_of(claims_of(declared, [holder]), declared.get(waiting) ?? new Set()) !== undefined
}

const PARKED_NOTE = 'parked with its work still in its lane, until it resumes or is withdrawn'

// ` — paused since 01:28 by lane:pause` for a holder whose lane is paused: it holds the path while
// nothing moves, so the wait lasts until someone resumes it.
function paused_tail(clash: Clash, lanes: LaneRecords): string {
	const note = lane_state.paused_note(lanes.get(String(clash.holder)))

	return note === undefined ? '' : ` — ${note}`
}

// A parked holder's tail: it waits on a person, so the wait lasts until it resumes or is withdrawn.
function holder_tail(clash: Clash, walk: Walk): string {
	if (walk.parked.has(clash.holder)) return ` — ${PARKED_NOTE}`

	return paused_tail(clash, walk.lanes)
}

function clash_note(child: EpicChild, clash: Clash, walk: Walk): string {
	const waiting = session_cite.issue(child.number, undefined, child.repo)
	const holder = session_cite.issue(clash.holder, undefined, child.repo)

	return `${waiting} waits: its \`${clash.path}\` overlaps \`${clash.claimed}\`, which ${holder} declares${holder_tail(clash, walk)}.`
}

interface Walk {
	claims: Map<string, number>
	lanes: LaneRecords
	parked: ReadonlySet<number>
	offered: Array<EpicChild>
	withheld: Array<EpicChild>
	notes: Array<string>
}

// The claims a candidate is weighed against: never its own, which a kept yielded issue — parked holder
// and candidate at once — would otherwise wait on forever (joshuafolkken/kit#9766).
function others_claims(claims: ReadonlyMap<string, number>, child: EpicChild): Map<string, number> {
	return new Map([...claims].filter(([, holder]) => holder !== child.number))
}

function visit(walk: Walk, child: EpicChild, paths: ReadonlySet<string>): void {
	const clash = clash_of(others_claims(walk.claims, child), paths)

	if (clash === undefined) {
		walk.offered.push(child)
		for (const path of paths) walk.claims.set(path, child.number)

		return
	}

	walk.withheld.push(child)
	walk.notes.push(clash_note(child, clash, walk))
}

function merged_notice(
	notice: string | undefined,
	notes: ReadonlyArray<string>,
): string | undefined {
	const parts = notice === undefined ? notes : [notice, ...notes]

	return parts.length === 0 ? undefined : parts.join('\n')
}

// Whether `left` declares a path that overlaps one `right` declares — the pair the human-stop order
// reads before the walk.
function overlapping(declared: Declared, context: SeparateContext): Overlapping {
	return (left, right) => {
		const claims = [...paths_of(right, declared, context.repo)].map((path): [string, number] => [
			path,
			right.number,
		])

		return clash_of(new Map(claims), paths_of(left, declared, context.repo)) !== undefined
	}
}

// `selection` with every offered candidate that declares a path overlapping one a running lane, a
// parked lane holding its work, or an earlier candidate already declares moved to `withheld`, in offer
// order.
function separate(
	selection: SoloSelection,
	declared: Declared,
	context: SeparateContext,
): SoloSelection {
	const walk: Walk = {
		claims: held_claims(declared, context, selection.offered),
		lanes: context.lanes ?? new Map(),
		parked: new Set(context.parked),
		offered: [],
		withheld: [],
		notes: [],
	}

	const order = backlog_human_stop_order.ordered(
		selection.offered,
		overlapping(declared, context),
		context.yielded,
	)

	for (const child of order) visit(walk, child, paths_of(child, declared, context.repo))

	const notice = merged_notice(selection.notice, walk.notes)
	const withheld = [...walk.withheld, ...selection.withheld]

	return { offered: walk.offered, withheld, ...(notice !== undefined && { notice }) }
}

const backlog_overlap = {
	declared_of,
	claims_meet,
	code_spans,
	declared_paths,
	holds,
	is_file_claim,
	overlap_neighbors,
	path_claims,
	path_clash,
	running_clash,
	running_numbers,
	separate,
	with_resolved_names,
}

export { backlog_overlap }
export type { Clash, Declared, OverlapCandidate }
