import semver from 'semver'

// What a release is, decided from main's history alone.
//
// **A version is a property of main's history, not of a branch.** `bump-version.ts` reads the local
// `package.json` and increments it, so two branches cut from the same version both claim the same
// next number — and git's three-way merge does not report two branches writing the same line to the
// same value as a conflict. What surfaces instead is one version carrying two issues, with the other
// version never existing.
//
// The answer is to stop asking a branch. `pending` is how many merges main has taken since the commit
// that last changed the version, and the release raises the version by that many minors. There is one
// place that decides, and it looks only at main at the moment it runs — which is why no lock, no
// reserved number and no queue is needed.

interface VersionedCommit {
	sha: string
	version: string | undefined
}

interface ReleasePlan {
	base: string
	pending: number
	// When the oldest unreleased merge landed (epoch ms); `undefined` with nothing pending or unread.
	oldest_merge_ms?: number | undefined
	current_version: string
	next_version: string
}

const PENDING_ICON = '🚚'
const SHORT_SHA_LENGTH = 7

// The version immediately before `commits[index]`. `commits` is newest-first and lists only the
// commits that touched `package.json` along main's own first-parent line, so that version is exactly
// `commits[index + 1]`'s: by construction nothing between the two changed the file.
// `oldest_parent_version` closes the list at its far end, where there is no neighbor to compare with.
//
// **The fallback belongs to the end of the list and nowhere else.** `read_version_at` answers
// `undefined` for any revision whose `package.json` could not be read — absent, malformed, or a
// `git show` that failed — so a `?? oldest_parent_version` written on the neighbor's *version*
// would fire in the middle of the list too, comparing against a version several commits older and
// declaring a base far too new. The bounds check asks about the neighbor's existence instead.
function previous_version_of(
	commits: ReadonlyArray<VersionedCommit>,
	index: number,
	oldest_parent_version: string | undefined,
): string | undefined {
	const previous = commits[index + 1]

	return previous === undefined ? oldest_parent_version : previous.version
}

// **The newest commit whose `package.json` version differs from the version immediately before it.**
//
// **A commit that touched `package.json` without moving the version is skipped**, which is what makes
// this right once children stop bumping: a dependency update rewrites the
// file every time and must not be mistaken for a release.
//
// **Both sides have to be readable for this to be a version change.** An unreadable neighbor makes
// the comparison unanswerable, and the search carries on to older commits rather than declaring one:
// a base that is too new under-counts the merges since it, and the release then ships fewer minors
// than issues — silently, which is the one failure this command exists to prevent. Finding no base at
// all is reported as a failure by the caller, which is the honest end of the same reasoning.
//
// **The one exception is the version's introduction.** With `history_complete` the list reaches the
// first commit that touched `package.json` (the log ran out before its limit), so nothing older
// carries a version: an absent version before the oldest commit is known, not unread, and the
// version there is the one the repository started with. A fresh repository's first release needs it.
function is_version_change(
	version: string | undefined,
	previous: string | undefined,
	is_introduced: boolean,
): boolean {
	if (version === undefined) return false

	return previous === undefined ? is_introduced : version !== previous
}

function find_version_base(
	commits: ReadonlyArray<VersionedCommit>,
	oldest_parent_version: string | undefined,
	is_history_complete = false,
): string | undefined {
	const last_index = commits.length - 1
	const found = commits.find((commit, index) => {
		const previous = previous_version_of(commits, index, oldest_parent_version)

		return is_version_change(commit.version, previous, is_history_complete && index === last_index)
	})

	return found?.sha
}

// **Raising the version by `pending` minors.** `semver.inc(v, 'minor')` applied N times zeroes the
// patch once and adds one to the minor each time, so N applications are a single addition — written
// as one here rather than as a loop, because the loop would only be re-deriving that identity.
//
// **`pending === 0` returns the current version untouched, and that needs its own branch.** The
// arithmetic zeroes the patch, so `1.339.4` with nothing pending would come back as `1.339.0` — a
// *downgrade* carried inside every `ReleasePlan`, including the ones whose caller decides not to
// release at all.
function next_version(current: string, pending: number): string {
	const parsed = semver.parse(current)

	if (parsed === null) throw new Error(`Invalid version format: ${current}`)

	if (pending === 0) return parsed.version

	return `${String(parsed.major)}.${String(parsed.minor + pending)}.0`
}

function short_sha(sha: string): string {
	return sha.slice(0, SHORT_SHA_LENGTH)
}

// **The count is the line a person reads**, which is why it is built here rather than at each caller:
// the release command prints it, and so does anything else that wants to say how much is waiting to
// ship.
const MS_PER_MINUTE = 60_000
const MINUTES_PER_HOUR = 60

function format_age(age_ms: number): string {
	const minutes = Math.max(0, Math.floor(age_ms / MS_PER_MINUTE))

	if (minutes < MINUTES_PER_HOUR) return `${String(minutes)}m`

	return `${String(Math.floor(minutes / MINUTES_PER_HOUR))}h`
}

// The age of the oldest one goes beside it (joshuafolkken/kit#9499): a count says how much waits, the
// age how long — and the median merge waited 39.5 h for a release nobody saw was owed.
function format_pending_line(pending: number, age_ms?: number): string {
	const line = `${PENDING_ICON} unreleased merges on main: ${String(pending)}`

	return age_ms === undefined ? line : `${line} (oldest ${format_age(age_ms)} ago)`
}

// The oldest unreleased merge's age at `now_ms`, or `undefined` when there is none to age.
function oldest_age_ms(plan: ReleasePlan | undefined, now_ms: number): number | undefined {
	const oldest = plan?.oldest_merge_ms

	return oldest === undefined ? undefined : now_ms - oldest
}

function format_nothing_to_release(base: string): string {
	return [
		format_pending_line(0),
		`  Nothing to release — no merge has landed on main since ${short_sha(base)}, the commit that last changed the version.`,
	].join('\n')
}

function format_plan(plan: ReleasePlan, now_ms = Date.now()): string {
	return [
		format_pending_line(plan.pending, oldest_age_ms(plan, now_ms)),
		`  base ${short_sha(plan.base)} · ${plan.current_version} → ${plan.next_version}`,
	].join('\n')
}

const release_plan = {
	find_version_base,
	previous_version_of,
	format_nothing_to_release,
	format_age,
	format_pending_line,
	format_plan,
	oldest_age_ms,
	next_version,
	short_sha,
}

export { release_plan }
export type { ReleasePlan, VersionedCommit }
