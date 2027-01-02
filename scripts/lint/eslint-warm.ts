import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { git_spawn_sync } from '#scripts/git/git-spawn-sync'
import { resolve_tsx_runner } from '#scripts/josh/josh-logic'
import { LINT_TIMEOUT_MS } from '#scripts/lib/timeouts'
import { eslint_daemon } from './eslint-daemon'
import { eslint_daemon_calls } from './eslint-daemon-calls'
import { linter_choice } from './linter-choice'

// Warms a fresh checkout's eslint daemon before its first edit (joshuafolkken/kit#4720). A cold
// daemon took 5–8 s on the first edit hook's lint and 0.1–1.3 s once warm; `eslint_d start` alone
// warms nothing — its first lint still took 8 s — because the cost is eslint loading the config, the
// plugins and the TypeScript parser, which only a lint of a TypeScript source pays. The daemon holds
// no type program (joshuafolkken/kit#6768), so that is all the warm-up loads.
//
// **The lint goes through `eslint_daemon.run` rather than the bare daemon**, so the daemon it starts
// is recorded with its fingerprint: an unrecorded one is stale to `josh lint:related` and the
// pre-commit hook, which would stop and cold-start it on their first run.

const WARM_CLI = fileURLToPath(new URL('eslint-warm-cli.ts', import.meta.url))
// One TypeScript source; a declaration file can be ignored by the flat config.
const TYPED_SOURCES: ReadonlyArray<string> = ['ls-files', '--', '*.ts', ':!*.d.ts']
// A project with no TypeScript still loads its config and plugins through this.
const FALLBACK_TARGET = 'eslint.config.js'
const LINE_SEPARATOR = '\n'

function warm_target(project_root: string): string {
	const listed = git_spawn_sync.read(TYPED_SOURCES, { cwd: project_root }) ?? ''
	const [first] = listed.split(LINE_SEPARATOR)

	return first === undefined || first === '' ? FALLBACK_TARGET : first
}

// Bounded, so a daemon that never answers ends the detached warm-up instead of orphaning it
// (joshuafolkken/kit#5047); a timed-out warm-up leaves the first edit cold, as before.
async function warm(project_root: string): Promise<void> {
	await eslint_daemon.run(['exec', 'eslint', warm_target(project_root)], {
		project_root,
		timeout_ms: LINT_TIMEOUT_MS,
		call: { caller: eslint_daemon_calls.DAEMON_CALLER.WARM, files: 1 },
	})
}

function ignore_error(): void {
	// A warm-up that could not start leaves the first edit cold, as it was before.
}

// Detached and unreferenced, so the caller neither waits for the lint nor keeps its process alive
// for it. Best-effort: nothing here may fail the caller.
//
// **A test run starts none** (joshuafolkken/kit#5047): suites drive a real `lane open` in scratch
// trees, and one that forgot to mock this module left a detached warm-up behind each time.
// **Nor does a project that lints with Oxlint**: nothing there reads the daemon.
function start(project_root: string): void {
	if (process.env['VITEST'] !== undefined || linter_choice.uses_oxlint(project_root)) return

	try {
		const runner = resolve_tsx_runner()
		const options = { cwd: project_root, detached: true, stdio: 'ignore' } as const
		const child = spawn(runner.executable, [...runner.leading_arguments, WARM_CLI], options)

		child.on('error', ignore_error)
		child.unref()
	} catch {
		ignore_error()
	}
}

const eslint_warm = { start, warm }

export { eslint_warm }
