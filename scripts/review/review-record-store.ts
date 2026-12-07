import { appendFile, mkdir, readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { durable_state } from '#scripts/josh/durable-state'
import { observation_ledger_home } from '#scripts/observations/observation-ledger-home'

// **Where the review round records live** (joshuafolkken/kit#9509): the `- rf:` / `- ri:` / `- rx:` /
// `- rb:` lines a run writes for its own pre-merge checks and `review:findings` reads. They are this
// clone's, not every machine's, so they sit in the common git directory's run state
// (`durable-state.ts`) — one file per issue, shared by every lane worktree, never committed — and go
// after 90 days unwritten (`durable-state-prune.ts`). The observation ledger (`.josh/observations/`)
// keeps only the `- k:` lines the second sighting counts across machines.

const { REVIEW_RECORD } = durable_state.PREFIX
const RECORD_SUFFIX = '.md'

function directory(): string {
	return durable_state.ensure(durable_state.root())
}

// Every default goes through the exported object, so a test points the whole store at its own
// directory with one spy on `directory`.
const store_home = { directory }

function file_path(issue: number, home: string = store_home.directory()): string {
	return path.join(home, `${REVIEW_RECORD}${String(issue)}${RECORD_SUFFIX}`)
}

function is_record_name(name: string): boolean {
	return name.startsWith(REVIEW_RECORD) && name.endsWith(RECORD_SUFFIX)
}

async function append(
	issue: number,
	lines: ReadonlyArray<string>,
	home: string = store_home.directory(),
): Promise<void> {
	if (lines.length === 0) return

	await mkdir(home, { recursive: true })
	await appendFile(file_path(issue, home), `${lines.join('\n')}\n`, 'utf8')
}

async function record_names(home: string): Promise<ReadonlyArray<string>> {
	try {
		const names = await readdir(home)

		return names
			.filter((name) => is_record_name(name))
			.toSorted((left, right) => left.localeCompare(right))
	} catch {
		return []
	}
}

async function read_record(target: string): Promise<string> {
	try {
		const content = await readFile(target, 'utf8')

		return content.length === 0 || content.endsWith('\n') ? content : `${content}\n`
	} catch {
		return ''
	}
}

// Every issue's records, read as one, in name order — `review:findings` counts across all of them,
// and a check of one issue finds its lines by the `#<issue>` each carries. Empty when none was written.
async function read(home: string = store_home.directory()): Promise<string> {
	const names = await record_names(home)
	const contents = await Promise.all(
		names.map(async (name) => await read_record(path.join(home, name))),
	)

	return contents.join('')
}

// The records, for a checkout that keeps the observation ledger — `undefined` for one without the
// directory: a consumer repository that never records a round, which the pre-merge checks read as
// `not-required` (unchanged by the move, joshuafolkken/kit#9509).
async function read_kept(root: string): Promise<string | undefined> {
	if (!(await observation_ledger_home.is_kept(root))) return undefined

	return await read()
}

const review_record_store = Object.assign(store_home, { append, file_path, read, read_kept })

export { review_record_store }
