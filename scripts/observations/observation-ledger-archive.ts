import { existsSync } from 'node:fs'
import { appendFile, readdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { git_gh_issue_alias_graphql } from '#scripts/gh/git-gh-issue-alias-graphql'
import { error_text } from '#scripts/lib/error-message'
import { z } from 'zod'
import { LEDGER_FILE_EXTENSION, OBSERVATION_LEDGER_DIRECTORY } from './observation-ledger'
import { observation_ledger_home } from './observation-ledger-home'

// The ledger's retention: archive, never expire (`docs/maintainers/workflow-commands-rationale.md` →
// "Observation ledger" → "Retention policy", joshuafolkken/kit#7336). A closed issue's `<issue>.md` moves, verbatim and in
// name order, into `archive-YYYY-MM.md` for the month the issue closed — the same directory, so
// `observation_ledger_home.read` still counts every line.
//
// **Only `observations:flush` runs it, on the default branch**: parallel lanes writing one archive
// file would conflict. An issue GitHub did not answer as closed keeps its file until a later flush.

const ARCHIVE_PREFIX = 'archive-'
const ISSUE_FILE_PATTERN = /^(?<issue>\d+)\.md$/u
const CLOSED_FIELDS = 'state closedAt'
const CLOSED_STATE = 'CLOSED'
const MONTH_END = 7
const NONE = 0
const ARCHIVED_LINE = "closed issues' ledger file(s) moved into the monthly archive files."
const ARCHIVE_FAILED_LINE =
	"Could not archive the closed issues' ledger files; the next flush retries:"

const closed_schema = z.object({ state: z.string(), closedAt: z.string().nullish() })

interface IssueFile {
	name: string
	issue: number
}

function issue_file_of(name: string): IssueFile | undefined {
	const issue = ISSUE_FILE_PATTERN.exec(name)?.groups?.['issue']

	if (issue === undefined) return undefined

	return { name, issue: Number(issue) }
}

function issue_files(names: ReadonlyArray<string>): Array<IssueFile> {
	return names
		.toSorted((left, right) => left.localeCompare(right))
		.flatMap((name) => issue_file_of(name) ?? [])
}

function archive_name(closed_at: string): string {
	return `${ARCHIVE_PREFIX}${closed_at.slice(0, MONTH_END)}${LEDGER_FILE_EXTENSION}`
}

// The archive file of each closed issue; an open issue, or one GitHub did not answer, is absent.
async function closed_archives(issues: ReadonlyArray<number>): Promise<Map<number, string>> {
	const read = await git_gh_issue_alias_graphql.read_aliased(issues, CLOSED_FIELDS, closed_schema)

	return new Map(
		[...read.answers].flatMap(([issue, answer]) =>
			answer.state === CLOSED_STATE && typeof answer.closedAt === 'string'
				? [[issue, archive_name(answer.closedAt)] as const]
				: [],
		),
	)
}

function by_archive(
	files: ReadonlyArray<IssueFile>,
	archives: ReadonlyMap<number, string>,
): Map<string, Array<IssueFile>> {
	const groups = new Map<string, Array<IssueFile>>()

	for (const file of files) {
		const target = archives.get(file.issue)

		if (target !== undefined) groups.set(target, [...(groups.get(target) ?? []), file])
	}

	return groups
}

// Written before the sources are removed: a stop between the two leaves a duplicate in the working
// tree, which `git checkout` undoes, rather than a lost line.
async function move(
	directory: string,
	target: string,
	files: ReadonlyArray<IssueFile>,
): Promise<void> {
	const contents = await Promise.all(
		files.map(
			async (file) =>
				await observation_ledger_home.read_file(path.join(directory, file.name), true),
		),
	)

	await appendFile(path.join(directory, target), contents.join(''), 'utf8')
	await Promise.all(
		files.map(async (file) => {
			await rm(path.join(directory, file.name))
		}),
	)
}

// Moves every closed issue's ledger files into its month's archive, and answers how many it moved.
async function archive(root: string): Promise<number> {
	const directory = path.join(root, OBSERVATION_LEDGER_DIRECTORY)

	if (!existsSync(directory)) return NONE

	const files = issue_files(await readdir(directory))
	const groups = by_archive(files, await closed_archives(files.map((file) => file.issue)))
	const moved = [...groups.values()].flat()

	await Promise.all(
		[...groups].map(async ([name, group]) => {
			await move(directory, name, group)
		}),
	)

	return moved.length
}

// **An archive that fails never fails the flush**: the files stay where they are and the next flush
// moves them, so `0` is returned.
async function archive_reported(root: string): Promise<number> {
	try {
		const count = await archive(root)

		if (count > NONE) console.info(`Archived ${String(count)} ${ARCHIVED_LINE}`)

		return count
	} catch (error) {
		console.warn(`${ARCHIVE_FAILED_LINE} ${error_text.message_of(error)}`)

		return NONE
	}
}

const observation_ledger_archive = {
	ARCHIVE_FAILED_LINE,
	archive,
	archive_reported,
}

export { observation_ledger_archive }
