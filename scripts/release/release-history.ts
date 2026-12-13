import { git_command } from '#scripts/git/git-command'
import { json_value } from '#scripts/lib/json-value'
import { PACKAGE_JSON } from '#scripts/lib/package-manifest'
import { package_with_version_schema } from '#scripts/lib/schemas'
import { release_plan, type ReleasePlan, type VersionedCommit } from './release-plan'

// Reading main's history for the two numbers a release is made of: where the version last changed,
// and how many merges have landed since.

// How far back the search for "the commit that last changed the version" goes, counted in commits
// that touched `package.json`. Once children stop bumping that file still
// changes for every dependency update, so the base can sit several entries down — but a repository
// that has taken thirty `package.json` commits without a single release has a different problem, and
// guessing past that point would be worse than saying so.
const BASE_SEARCH_LIMIT = 30

// **Which ref the history is read from.** `josh release` runs on a pulled default branch, so `HEAD`
// is main there and the default is right. A caller on a feature branch names the ref it means —
// `origin/main` — because `--first-parent` from a branch tip walks that branch rather than main, and
// the count would silently omit every merge main took after the branch was cut.
const DEFAULT_TIP = 'HEAD'

// The reads this module makes, named so a test can answer them without a git repository. Production
// callers take the default and never pass one.
interface HistoryReader {
	log_first_parent: (limit: number, file_path: string, tip: string) => Promise<Array<string>>
	show_file: (spec: string) => Promise<string>
	count_merges: (range: string) => Promise<number>
	oldest_merge_ms: (range: string) => Promise<number | undefined>
	is_shallow: () => Promise<boolean>
}

const git_reader: HistoryReader = {
	log_first_parent: git_command.log_first_parent,
	show_file: git_command.show_file,
	count_merges: git_command.count_merges,
	oldest_merge_ms: git_command.oldest_merge_ms,
	is_shallow: git_command.is_shallow,
}

const SHALLOW_REFUSAL =
	'This clone is shallow: its history ends before the commit that last changed the version, so the merges since it cannot be counted. Run git fetch --unshallow, then retry.'

// The age is a remark beside the count, never a reason to lose it: a failed read drops only the age.
async function read_oldest_merge_ms(
	reader: HistoryReader,
	range: string,
): Promise<number | undefined> {
	try {
		return await reader.oldest_merge_ms(range)
	} catch {
		return undefined
	}
}

// **Undefined rather than a throw for a `package.json` that cannot be read as one.** A revision where
// the file is absent or malformed is not a version change, and the comparison above wants that
// expressed as "no version here" rather than as an exception that ends the search.
function parse_version(content: string | undefined): string | undefined {
	if (content === undefined) return undefined

	return json_value.parse_with(content, package_with_version_schema)?.version
}

async function read_version_at(
	reader: HistoryReader,
	reference: string,
): Promise<string | undefined> {
	try {
		// `./` is not decoration. `git show <sha>:package.json` resolves against the **repository
		// root**, while the `git log -- package.json` that produced these revisions resolves against
		// **cwd** — so run from a workspace sub-package the two halves would be comparing different
		// files, and every version comparison would be against the wrong one. `./` makes `show`
		// cwd-relative too, which is also what `read_workspace_version(process.cwd())` reads.
		return parse_version(await reader.show_file(`${reference}:./${PACKAGE_JSON}`))
	} catch {
		return undefined
	}
}

async function read_versioned_commits(
	reader: HistoryReader,
	tip: string,
): Promise<Array<VersionedCommit>> {
	const shas = await reader.log_first_parent(BASE_SEARCH_LIMIT, PACKAGE_JSON, tip)

	return await Promise.all(
		shas.map(async (sha) => ({ sha, version: await read_version_at(reader, sha) })),
	)
}

async function read_oldest_parent_version(
	reader: HistoryReader,
	commits: ReadonlyArray<VersionedCommit>,
): Promise<string | undefined> {
	const oldest = commits.at(-1)

	return oldest === undefined ? undefined : await read_version_at(reader, `${oldest.sha}^`)
}

// **Fewer entries than asked for means the log ran out: the oldest is where `package.json` began —
// unless the clone is shallow.** There the log stops at the shallow boundary, which would become the
// base and silently under-count every merge before it, so a base only the version's introduction
// would answer is refused in a shallow clone rather than taken.
async function read_introduced_base(
	reader: HistoryReader,
	commits: ReadonlyArray<VersionedCommit>,
	oldest_parent_version: string | undefined,
): Promise<string | undefined> {
	if (commits.length >= BASE_SEARCH_LIMIT) return undefined
	if (await reader.is_shallow()) throw new Error(SHALLOW_REFUSAL)

	return release_plan.find_version_base(commits, oldest_parent_version, true)
}

async function read_base(
	reader: HistoryReader = git_reader,
	tip: string = DEFAULT_TIP,
): Promise<string | undefined> {
	const commits = await read_versioned_commits(reader, tip)
	const oldest_parent_version = await read_oldest_parent_version(reader, commits)

	return (
		release_plan.find_version_base(commits, oldest_parent_version) ??
		(await read_introduced_base(reader, commits, oldest_parent_version))
	)
}

// The version `package.json` carries at a git revision. `josh release` reads it from
// `origin/<default>` rather than from the checkout's own `package.json`, so the number it raises is
// main's latest even when the run happens in a work tree cut for the release.
async function read_current_version(
	tip: string,
	reader: HistoryReader = git_reader,
): Promise<string | undefined> {
	return await read_version_at(reader, tip)
}

// **Undefined means the base could not be found**, never "there is nothing to release" — the two have
// to stay distinguishable, because one is a report and the other is a failure.
async function read_release_plan(
	current_version: string,
	reader: HistoryReader = git_reader,
	tip: string = DEFAULT_TIP,
): Promise<ReleasePlan | undefined> {
	const base = await read_base(reader, tip)

	if (base === undefined) return undefined

	const range = `${base}..${tip}`
	const pending = await reader.count_merges(range)

	return {
		base,
		pending,
		oldest_merge_ms: pending === 0 ? undefined : await read_oldest_merge_ms(reader, range),
		current_version,
		next_version: release_plan.next_version(current_version, pending),
	}
}

const release_history = {
	parse_version,
	read_base,
	read_current_version,
	read_release_plan,
	BASE_SEARCH_LIMIT,
}

export { release_history }
export type { HistoryReader }
