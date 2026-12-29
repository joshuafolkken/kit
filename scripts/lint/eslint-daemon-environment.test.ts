import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { untyped_environment } from '#eslint/untyped-environment.js'
import { temporary_directory } from '#tools/test/temporary-directory'
import { execa } from 'execa'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eslint_daemon_environment } from './eslint-daemon-environment'
import { eslint_heap } from './eslint-heap'

const directory = temporary_directory('suite')('eslint-daemon-environment-')
const DAEMON_ID = 'c'.repeat(16)
const IDENTITY = 'token 4321 77 hash'
// A daemon that looked `FORCE_COLOR` up and found it unset.
const UNSET_COLOR = '{"FORCE_COLOR":""}'

const PROJECT_ROOT = process.cwd()
const project_require = createRequire(path.join(PROJECT_ROOT, 'package.json'))
const ESLINT_DIRECTORY = path.dirname(project_require.resolve('eslint/package.json'))
const ESLINT_D_DIRECTORY = path.dirname(project_require.resolve('eslint_d/package.json'))
const CALLERS = [
	{ CLAUDE_SESSION_ID: 'session', NODE_OPTIONS: '--trace-warnings', FORCE_COLOR: '1' },
	{ npm_config_user_agent: 'pnpm', PATH: '/project/node_modules/.bin', NODE_OPTIONS: '' },
]

function module_url(relative: string): string {
	return pathToFileURL(path.join(ESLINT_D_DIRECTORY, relative)).href
}

// `eslint_d`'s own record name and the variables its daemon reads at start, from its own modules in a
// process launched the way kit launches the forwarder: from the project root, under the daemon
// environment and nothing else.
async function eslint_d_record(): Promise<string> {
	const script = [
		`const { createResolver } = await import('${module_url('lib/resolver.js')}')`,
		`const { configFile } = await import('${module_url('lib/config.js')}')`,
		`const { trackEnvironment } = await import('${module_url('lib/environment.js')}')`,
		`const file = configFile({ ...createResolver(), daemon_id: '${DAEMON_ID}' })`,
		String.raw`process.stdout.write(file + '\n' + JSON.stringify(trackEnvironment().reads))`,
	].join('\n')
	const result = await execa(process.execPath, ['--input-type=module', '-e', script], {
		cwd: PROJECT_ROOT,
		env: eslint_daemon_environment.environment(),
		extendEnv: false,
	})

	return result.stdout
}

// What `read` answers while the process runs under one caller's environment.
function under_caller<T>(variables: Record<string, string>, read: () => T): T {
	for (const [name, value] of Object.entries(variables)) vi.stubEnv(name, value)
	const answer = read()

	vi.unstubAllEnvs()

	return answer
}

// Writes a daemon's record for the project beside a temporary eslint.
function write_record(daemon_id: string, reads: string): string {
	const record = eslint_daemon_environment.record_file(directory, PROJECT_ROOT, daemon_id)

	writeFileSync(record, `${IDENTITY} ${reads}`)

	return record
}

function find_current(): ReturnType<typeof eslint_daemon_environment.find_current> {
	return eslint_daemon_environment.find_current(directory, PROJECT_ROOT)
}

beforeEach(() => {
	mkdirSync(directory, { recursive: true })
})

afterEach(() => {
	vi.unstubAllEnvs()
	rmSync(directory, { recursive: true, force: true })
})

// joshuafolkken/kit#8848: every caller reaches one daemon, whatever environment it runs under.
describe('eslint_daemon_environment.environment', () => {
	it('is the same for callers whose own environments differ', () => {
		const [first, second] = CALLERS.map((variables) =>
			under_caller(variables, eslint_daemon_environment.environment),
		)

		expect(first).toStrictEqual(second)
	})

	it('carries the heap, the untyped switch and the refusal of the bundled eslint, no color', () => {
		vi.stubEnv('FORCE_COLOR', '1')

		const environment = eslint_daemon_environment.environment()

		expect(environment).toMatchObject({
			NODE_OPTIONS: eslint_heap.with_heap(undefined),
			ESLINT_D_MISS: 'fail',
			...untyped_environment.environment(),
		})
		expect(environment).not.toHaveProperty('FORCE_COLOR')
	})
})

describe('eslint_daemon_environment.record_file', () => {
	// The pin on `eslint_d`'s record format: a release that moves the record, renames it or hashes
	// another input fails here rather than leaving kit reading a record that is never written.
	it("matches the record eslint_d's own modules write under the daemon environment", async () => {
		const written = await eslint_d_record()
		const [file, reads = ''] = written.split('\n', 2)
		const expected = eslint_daemon_environment.record_file(
			ESLINT_DIRECTORY,
			PROJECT_ROOT,
			DAEMON_ID,
		)
		const record = write_record(DAEMON_ID, reads)

		expect(file).toBe(expected)
		expect(reads).toContain('NODE_OPTIONS')
		expect(find_current()).toStrictEqual({ record, identity: IDENTITY })
	})
})

describe('eslint_daemon_environment.find_current', () => {
	it('finds one daemon for callers whose own environments differ', () => {
		const record = write_record(DAEMON_ID, UNSET_COLOR)

		for (const variables of CALLERS) {
			expect(under_caller(variables, find_current)?.record).toBe(record)
		}
	})

	it('passes over a daemon that read another environment', () => {
		write_record('0'.repeat(16), '{"NODE_OPTIONS":"another"}')
		const record = write_record(DAEMON_ID, UNSET_COLOR)

		expect(find_current()?.record).toBe(record)
	})

	it('finds a daemon whose record is caught empty while it is rewritten', () => {
		const record = write_record(DAEMON_ID, UNSET_COLOR)

		writeFileSync(record, '')
		const wait = vi.spyOn(Atomics, 'wait').mockImplementation(() => {
			write_record(DAEMON_ID, UNSET_COLOR)

			return 'timed-out'
		})
		const current = find_current()

		wait.mockRestore()

		expect(current).toStrictEqual({ record, identity: IDENTITY })
	})

	it.each(['', 'token 4321', `${IDENTITY} {"NODE_OPT`])('finds none in the text %j', (text) => {
		writeFileSync(write_record(DAEMON_ID, UNSET_COLOR), text)

		expect(find_current()).toBeUndefined()
	})
})

describe('eslint_daemon_environment.is_record_name', () => {
	it.each([`.eslint_d-${'a'.repeat(64)}`, `.eslint_d-${'a'.repeat(64)}-${DAEMON_ID}`])(
		'reads the daemon record %s',
		(name) => {
			expect(eslint_daemon_environment.is_record_name(name)).toBe(true)
		},
	)

	it.each(['.eslint_d', '.eslint_d-toolchain', '.eslint_d-calls', `.eslint_d-${'a'.repeat(63)}`])(
		'leaves %s alone',
		(name) => {
			expect(eslint_daemon_environment.is_record_name(name)).toBe(false)
		},
	)
})
