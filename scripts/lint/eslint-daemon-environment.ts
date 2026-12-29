import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { untyped_environment } from '#eslint/untyped-environment.js'
import { z } from 'zod'
import { eslint_heap } from './eslint-heap'

// `eslint_d` 15.1.2 keys a daemon on its forwarder's cwd and `--config`, then on the environment
// variables the daemon has read: the record beside the eslint it resolves is
// `.eslint_d-<sha256(JSON [cwd, config])>-<random daemon id>` (`eslint_d/lib/config.js` → `configFile`),
// its text is `<token> <port> <pid> <hash> <JSON of the variables read, each value hashed>`, and a
// forwarder uses the first daemon whose variables match its own (`lib/environment.js` →
// `matchesEnvironment`). A caller passing its own environment — the edit hook under the agent,
// `josh lint:related` under pnpm — reaches a daemon of its own, so a checkout kept two or three
// resident (joshuafolkken/kit#8848). Every kit launch of `eslint_d` passes this one environment, built
// from nothing the caller varies, so every caller reaches the same daemon.
// The record is located here rather than through an import: `eslint_d` is kit's dev dependency, which a
// consumer need not resolve. `eslint-daemon-environment.test.ts` runs `eslint_d`'s own modules under
// this environment, so a format change fails there.

const RECORD_PREFIX = '.eslint_d-'
// The daemon id is absent from the record of an `eslint_d` before 15.1.2.
const RECORD_NAME = /^\.eslint_d-[\da-f]{64}(?:-[\da-f]{16})?$/u
const DIGEST_ALGORITHM = 'sha256'
const FIELD_SEPARATOR = ' '
// `<token> <port> <pid> <hash>`, written once per daemon. The variables after them are rewritten
// whenever the daemon reads another one.
const IDENTITY_FIELDS = 4
const REWRITE_MS = 50
const NO_READS = '{}'
const READS = z.record(z.string(), z.string())
// kit passes no `--config` to the daemon, which `eslint_d` reads as an empty config path.
const NO_ESLINT_CONFIG = ''
// The caller variables passed on: the same for every process of one user's checkout. macOS adds
// `__CF_USER_TEXT_ENCODING` to a process environment that lacks it, so the daemon could read a
// variable kit left out; passing the caller's value keeps the two environments one.
const INHERITED: ReadonlyArray<string> = ['HOME', '__CF_USER_TEXT_ENCODING']
// The node running kit, then the system tools a rule or plugin may spawn — never the caller's PATH,
// which pnpm prefixes with the project's `.bin` directories.
const SYSTEM_PATH: ReadonlyArray<string> = ['/usr/bin', '/bin']

interface CurrentDaemon {
	record: string
	// The record's fixed fields, which name one started daemon.
	identity: string
}

function inherited(): NodeJS.ProcessEnv {
	const variables: NodeJS.ProcessEnv = {}

	for (const name of INHERITED) {
		const value = process.env[name]
		if (value !== undefined) variables[name] = value
	}

	return variables
}

// No `FORCE_COLOR`, which differs between a buffered caller and the edit hook: the forwarder reads
// its color level from its own pipe, so a daemon report is plain. The heap is the only `NODE_OPTIONS`.
function environment(): NodeJS.ProcessEnv {
	return {
		...inherited(),
		PATH: [path.dirname(process.execPath), ...SYSTEM_PATH].join(path.delimiter),
		NODE_OPTIONS: eslint_heap.with_heap(undefined),
		ESLINT_D_MISS: 'fail',
		...untyped_environment.environment(),
	}
}

// The forwarder's cwd is the physical directory it runs in, so a symlinked root is resolved first.
function record_file(eslint_directory: string, project_root: string, daemon_id: string): string {
	const key = JSON.stringify([realpathSync(project_root), NO_ESLINT_CONFIG])
	const digest = createHash(DIGEST_ALGORITHM).update(key).digest('hex')

	return `${eslint_directory}/${RECORD_PREFIX}${digest}-${daemon_id}`
}

// A daemon's record, as against kit's own records beside it (`.eslint_d-toolchain`, `.eslint_d-calls`).
function is_record_name(name: string): boolean {
	return RECORD_NAME.test(name)
}

// The order `eslint_d`'s own `.sort()` gives; no two names in one directory are equal.
function by_code_unit(left: string, right: string): number {
	return left < right ? -1 : 1
}

function list_records(eslint_directory: string): ReadonlyArray<string> {
	try {
		return readdirSync(eslint_directory)
			.filter((name) => is_record_name(name))
			.toSorted(by_code_unit)
			.map((name) => `${eslint_directory}/${name}`)
	} catch {
		return []
	}
}

function hash_value(value: string | undefined): string {
	if (value === undefined) return ''

	return createHash(DIGEST_ALGORITHM).update(value).digest('base64url')
}

function matches_environment(reads: string): boolean {
	const variables = environment()

	return Object.entries(READS.parse(JSON.parse(reads))).every(
		([name, hash]) => hash_value(variables[name]) === hash,
	)
}

// The daemon truncates its record before rewriting it, so an empty one is read again after the wait
// `eslint_d`'s own `loadConfig` takes: read as no daemon, it would let a stale one pass as current.
function read_fields(record: string): ReadonlyArray<string> {
	const text = readFileSync(record, 'utf8')
	if (text !== '') return text.split(FIELD_SEPARATOR)
	Atomics.wait(
		new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)),
		0,
		0,
		REWRITE_MS,
	)

	return readFileSync(record, 'utf8').split(FIELD_SEPARATOR)
}

function to_identity(fields: ReadonlyArray<string>): string {
	return fields.slice(0, IDENTITY_FIELDS).join(FIELD_SEPARATOR)
}

function read_identity(record: string): string {
	return to_identity(read_fields(record))
}

// Nothing for a daemon of another environment, and for a record removed or still being written.
function read_current(record: string): CurrentDaemon | undefined {
	try {
		const fields = read_fields(record)
		if (fields.length < IDENTITY_FIELDS) return undefined
		const reads = fields.slice(IDENTITY_FIELDS).join(FIELD_SEPARATOR) || NO_READS
		if (!matches_environment(reads)) return undefined

		return { record, identity: to_identity(fields) }
	} catch {
		return undefined
	}
}

// The daemon a kit launch reaches: `eslint_d` takes the first usable record in name order.
function find_current(eslint_directory: string, project_root: string): CurrentDaemon | undefined {
	const prefix = record_file(eslint_directory, project_root, '')

	return list_records(eslint_directory)
		.filter((record) => record.startsWith(prefix))
		.map((record) => read_current(record))
		.find((current) => current !== undefined)
}

const eslint_daemon_environment = {
	environment,
	find_current,
	is_record_name,
	list_records,
	read_identity,
	record_file,
}

export { eslint_daemon_environment }
