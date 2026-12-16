import { randomUUID } from 'node:crypto'
import {
	cpSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { git_spawn_sync } from '#scripts/git/git-spawn-sync'
import { git_worktree } from '#scripts/git/git-worktree'
import { repository_lock } from '#scripts/git/repository-lock'
import { lane_install } from '#scripts/lane/lane-install'
import { error_text } from '#scripts/lib/error-message'
import { poll } from '#scripts/lib/poll'
import { SUITE_TIMEOUT_MS } from '#scripts/lib/timeouts'
import { z } from 'zod'
import { observation_ledger, OBSERVATION_LEDGER_DIRECTORY } from './observation-ledger'

const LOCK_WAIT_MS = 30_000
const COMMIT_MESSAGE = 'Record observation ledger entries'
const ATTEMPTS = 5
const INTERVAL_MS = 250
const BRANCH_PREFIX = 'observations/'
// Recovery entries a landed flush leaves behind; `state.json` itself is removed last.
const FINISHED_ENTRY = /^(?:attempt-\d+|state\.json\.completed-.+)$/u
const COMPLETED_PREFIX = 'state.json.completed-'
const snapshot_schema = z.object({
	name: z.string(),
	content: z.string().optional(),
	base: z.string().optional(),
})
type SnapshotFile = z.infer<typeof snapshot_schema>
const state_schema = z.object({
	branch: z.string(),
	base: z.string(),
	tree: z.string(),
	archived: z.number().optional(),
	landed: z.boolean().optional(),
	initialized: z.boolean().optional(),
	committed: z.boolean().optional(),
	installed: z.boolean().optional(),
	index: z.string(),
	files: z.array(snapshot_schema),
	reconciled: z.array(snapshot_schema).optional(),
})
type State = z.infer<typeof state_schema>

interface Steps {
	prepare: () => Promise<number>
	publish: (branch: string, archived: number) => Promise<void>
	// `true` once the source checkout is on the fresh default branch and the flush must be recut there.
	refresh: (branch: string) => Promise<boolean>
}

// What a recut discards: the progress made on the stale base, so it is redone on the fresh one.
const RECUT_CLEARED = {
	archived: undefined,
	committed: undefined,
	initialized: undefined,
	installed: undefined,
	reconciled: undefined,
}

function lock_failure(error: unknown): undefined {
	if (!/index\.lock.*(?:File exists|exists)/su.test(error_text.message_of(error))) throw error
}

async function retry(work: () => Promise<unknown>): Promise<void> {
	const state: { failure?: unknown } = {}
	const is_complete = await poll.poll_for(
		async () => {
			try {
				await work()
				delete state.failure
			} catch (error) {
				lock_failure(error)
				state.failure = error
			}

			return state.failure === undefined ? true : undefined
		},
		{ attempts: ATTEMPTS, interval_ms: INTERVAL_MS },
	)
	if (is_complete === undefined) throw state.failure
}

function read(root: string, name: string): string | undefined {
	const target = path.join(root, name)
	if (!existsSync(target)) return undefined
	if (!lstatSync(target).isFile()) throw new Error(`Not a regular ledger file: ${target}`)

	return readFileSync(target, 'utf8')
}

function write(root: string, name: string, content: string | undefined): void {
	const target = path.join(root, name)

	if (content === undefined) {
		rmSync(target, { force: true })

		return
	}

	mkdirSync(path.dirname(target), { recursive: true })
	writeFileSync(target, content, 'utf8')
}

async function capture(root: string): Promise<Array<SnapshotFile>> {
	const output = await git_spawn.read([
		'-C',
		root,
		'ls-files',
		'-z',
		'--cached',
		'--others',
		'--exclude-standard',
	])
	const names = new Set(
		output.split('\0').filter((name) => observation_ledger.is_ledger_path(name)),
	)

	return [...names].map((name) => ({
		name,
		content: read(root, name),
	}))
}

function reconciled_content(file: SnapshotFile, suffix: string): string | undefined {
	if (suffix === '' && file.base === undefined) return undefined

	return (file.base ?? '') + suffix
}

// The lines `current` appended to `original`; anything else is refused before it can be carried.
function appended(name: string, current = '', original = ''): string {
	if (!current.startsWith(original)) {
		throw new Error(`Ledger changed beyond an append: ${name}; recovery retained`)
	}

	return current.slice(original.length)
}

// Base plus the appended lines, never the snapshot's whole text: a line the base removed stays removed.
function apply(root: string, files: ReadonlyArray<SnapshotFile>): void {
	for (const file of files) {
		write(root, file.name, reconciled_content(file, appended(file.name, file.content, file.base)))
	}
}

function reconciled_file(root: string, file: SnapshotFile): SnapshotFile {
	const suffix = appended(file.name, read(root, file.name), file.content)

	return { ...file, content: reconciled_content(file, suffix) }
}

function starts_with(current = '', expected = ''): boolean {
	return current.startsWith(expected)
}

function restore_file(root: string, file: SnapshotFile, before: SnapshotFile | undefined): void {
	const current = read(root, file.name)
	if (current === file.content) return

	if (before !== undefined && starts_with(current, before.content)) {
		write(root, file.name, reconciled_file(root, before).content)

		return
	}

	if (!starts_with(current, file.content)) throw new Error(`Recovery conflict: ${file.name}`)
}

function restore(
	root: string,
	before: ReadonlyArray<SnapshotFile>,
	after: ReadonlyArray<SnapshotFile>,
): void {
	for (const file of after) {
		restore_file(
			root,
			file,
			before.find((entry) => entry.name === file.name),
		)
	}
}

function save(target: string, state: State): void {
	writeFileSync(`${target}.tmp`, JSON.stringify(state), 'utf8')
	renameSync(`${target}.tmp`, target)
}

async function location(root: string): Promise<string> {
	const own = await git_spawn.read(['-C', root, 'rev-parse', '--absolute-git-dir'])
	const directory = path.join(own, 'josh', 'observation-flush')

	mkdirSync(directory, { recursive: true })

	return path.join(directory, 'state.json')
}

// The source checkout's commit, index and ledger files — what the flush branch is cut from and carries.
async function snapshot(root: string): Promise<Pick<State, 'base' | 'index' | 'files'>> {
	return {
		base: await git_command.head_commit(),
		index: await git_spawn.read(['-C', root, 'diff', '--cached', '--binary']),
		files: await capture(root),
	}
}

async function create(root: string, branch: string, target: string): Promise<State> {
	const existing = git_spawn_sync.read(
		['show-ref', '--verify', `refs/heads/${branch}`],
		git_spawn_sync.located(root),
	)
	const state = {
		branch: existing === undefined ? branch : `${branch}-${randomUUID()}`,
		tree: `${path.dirname(target)}/tree`,
		...(await snapshot(root)),
	}

	save(target, state)

	return state
}

// The tree is reset to `base` because nothing was prepared on it yet — a recut moves `base` past
// the branch's stale commit.
async function initialize(root: string, state: State, target: string): Promise<void> {
	if (state.initialized === true) return
	const existing = git_spawn_sync.read(
		['show-ref', '--verify', `refs/heads/${state.branch}`],
		git_spawn_sync.located(root),
	)

	if (!existsSync(state.tree)) {
		await git_worktree.worktree_add(
			state.tree,
			state.branch,
			existing === undefined ? state.base : undefined,
		)
	}

	await git_spawn.read(['-C', state.tree, 'reset', '--hard', state.base])
	Object.assign(state, {
		files: state.files.map((file) => ({ ...file, base: read(state.tree, file.name) })),
		initialized: true,
	})
	save(target, state)
}

// **A resumed flush is recut from the fresh default branch unless it landed or may still land**
// (joshuafolkken/kit#9821). Republishing its commit reopened a pull request cut from a base the
// default branch had since moved past, which conflicted for good. The source checkout still holds
// every appended line until `finish`, so the snapshot is retaken there and the flush redone on the
// same branch, whose push replaces the stale commit.
async function resumed(root: string, state: State, target: string, steps: Steps): Promise<State> {
	if (state.landed === true || !(await steps.refresh(state.branch))) return state
	Object.assign(state, RECUT_CLEARED, await snapshot(root))
	save(target, state)

	return state
}

function saved(target: string): State {
	return state_schema.parse(JSON.parse(readFileSync(target, 'utf8')))
}

async function load(root: string, branch: string, target: string, steps: Steps): Promise<State> {
	const state = existsSync(target)
		? await resumed(root, saved(target), target, steps)
		: await create(root, branch, target)

	await initialize(root, state, target)

	return state
}

async function pending(root: string): Promise<boolean> {
	return existsSync(await location(root))
}

async function reset_preparation(state: State, target: string): Promise<void> {
	const ledger = path.join(state.tree, OBSERVATION_LEDGER_DIRECTORY)

	if (existsSync(ledger)) {
		cpSync(ledger, `${path.dirname(target)}/attempt-${String(Date.now())}`, { recursive: true })
	}

	await git_spawn.read(['reset', '--hard', state.base])
	await git_spawn.read(['clean', '-fd', '--', OBSERVATION_LEDGER_DIRECTORY])
	apply(state.tree, state.files)
}

async function stage(): Promise<void> {
	const status = await git_command.status()
	const unstaged = status
		.split('\n')
		.filter((line) => line[1] !== ' ')
		.join('\n')
	const names = observation_ledger.ledger_paths(unstaged)

	for (const name of names) {
		// eslint-disable-next-line no-await-in-loop -- each git add exclusively owns this index
		await retry(async () => await git_spawn.read(['add', '--', name]))
	}
}

async function prepare(state: State, target: string, steps: Steps): Promise<void> {
	if ((await git_command.head_commit()) !== state.base) return

	if (state.archived === undefined) {
		await reset_preparation(state, target)
		Object.assign(state, { archived: await steps.prepare() })
		save(target, state)
	}

	await stage()
	if (!observation_ledger.has_pending_append(await git_command.status())) return
	await retry(async () => await git_spawn.read(['commit', '-m', COMMIT_MESSAGE], SUITE_TIMEOUT_MS))
}

async function publish(state: State, target: string, steps: Steps): Promise<void> {
	const is_committed = (await git_command.head_commit()) !== state.base

	Object.assign(state, { committed: is_committed })
	save(target, state)
	if (is_committed) await steps.publish(state.branch, state.archived ?? 0)

	Object.assign(state, { landed: true })
	save(target, state)
}

async function install(state: State, target: string): Promise<void> {
	if (state.installed === true) return
	const result = await lane_install.install_dependencies(state.tree)

	if (!result.is_installed) {
		throw new Error(`Flush worktree dependency installation failed: ${result.output}`)
	}

	Object.assign(state, { installed: true })
	save(target, state)
}

async function inside(state: State, target: string, steps: Steps): Promise<void> {
	if (state.landed === true) return
	const previous = process.cwd()

	try {
		process.chdir(state.tree)
		await install(state, target)
		await prepare(state, target, steps)
		await publish(state, target, steps)
	} finally {
		process.chdir(previous)
	}
}

function remove_finished_entries(directory: string): void {
	for (const name of readdirSync(directory)) {
		if (FINISHED_ENTRY.test(name)) {
			rmSync(path.join(directory, name), { recursive: true, force: true })
		}
	}
}

// This flush's branch and each one an earlier flush recorded as completed have landed.
function landed_branches(directory: string, state: State): ReadonlyArray<string> {
	const recorded = readdirSync(directory)
		.filter((name) => name.startsWith(COMPLETED_PREFIX))
		.map((name) => `${BRANCH_PREFIX}${name.slice(COMPLETED_PREFIX.length)}`)

	return [state.branch, ...recorded]
}

// An unlanded flush branch with a commit no other ref reaches holds the only copy of its lines.
// An unreadable answer counts as holding one, so the branch is kept.
function holds_only_copy(root: string, branch: string): boolean {
	const reference = `refs/heads/${branch}`
	const unique = git_spawn_sync.read(
		['rev-list', '-1', reference, '--not', `--exclude=${reference}`, '--all'],
		git_spawn_sync.located(root),
	)

	return unique !== ''
}

// git deletes each named branch it can and refuses one still checked out in a worktree — a pending
// recovery's tree — so that branch is kept; a non-zero exit (a refusal, or no branch left to name)
// is not an error here.
async function remove_flush_branches(root: string, landed: ReadonlyArray<string>): Promise<void> {
	const output = await git_spawn.read([
		'-C',
		root,
		'for-each-ref',
		'--format=%(refname:short)',
		`refs/heads/${BRANCH_PREFIX}`,
	])
	const branches = output
		.split('\n')
		.filter((name) => name !== '' && (landed.includes(name) || !holds_only_copy(root, name)))

	git_spawn_sync.read(['branch', '-D', ...branches], git_spawn_sync.located(root))
}

// The state file goes last, so a crash mid-cleanup reruns this idempotent finish.
async function clean_up(root: string, state: State, target: string): Promise<void> {
	const directory = path.dirname(target)

	await remove_flush_branches(root, landed_branches(directory, state))
	remove_finished_entries(directory)
	rmSync(target, { force: true })
}

async function finish(root: string, state: State, target: string): Promise<void> {
	const index = await git_spawn.read(['-C', root, 'diff', '--cached', '--binary'])
	if (index !== state.index) throw new Error('Source index changed during flush; recovery retained')
	state.reconciled ??= state.files.map((file) => reconciled_file(root, file))
	save(target, state)
	restore(root, state.files, state.reconciled)
	if (existsSync(state.tree)) await git_worktree.worktree_remove(state.tree)
	await clean_up(root, state, target)
}

async function transact(root: string, branch: string, steps: Steps): Promise<string> {
	const target = await location(root)

	try {
		const state = await load(root, branch, target, steps)

		await inside(state, target, steps)
		await finish(root, state, target)

		return state.committed === true ? state.branch : ''
	} catch (error) {
		throw new Error(
			`${error_text.message_of(error)} — observations recovery: ${target}; rerun observations:flush (an unlanded flush is cut again from the fresh default branch); do not remove the recovery tree`,
			{ cause: error },
		)
	}
}

async function run(root: string, branch: string, steps: Steps): Promise<string> {
	const lock = repository_lock.lock_path('josh-observation-flush-', root)
	const result = await repository_lock.with_lock(
		async () => await transact(root, branch, steps),
		lock,
		LOCK_WAIT_MS,
	)
	if (result === undefined) throw new Error('Observation flush is already running; retry later')

	return result
}

const observations_flush_transaction = { BRANCH_PREFIX, pending, run }

export { observations_flush_transaction }
