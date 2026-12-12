import { package_path } from '#scripts/init/init-paths'
import { session_cite } from '#scripts/issue/session-cite'
import { resolve_tsx_runner } from '#scripts/josh/josh-logic'
import { stamp_file } from '#scripts/josh/stamp-file'
import { MS_PER_MINUTE } from '#scripts/lib/timeouts'
import { detached_launch } from '#scripts/run/detached-launch'
import { run_ship_lap } from '#scripts/run/ship/run-ship-lap'
import { execa } from 'execa'

const LABEL_SCRIPT = 'scripts/run/label/run-label-main.ts'
const SWEEP_SCRIPT = 'scripts/run/tidy/run-tidy-main.ts'
const COLLECT_SCRIPT = 'scripts/run/handoff/run-handoff-collect-main.ts'
const HOLD_PARENT = 'run:entry › run:hold'

function argv(
	script: string,
	args: ReadonlyArray<string>,
): { command: string; args: Array<string> } {
	const runner = resolve_tsx_runner()

	return {
		command: runner.executable,
		args: [...runner.leading_arguments, package_path(script), ...args],
	}
}

function background(script: string, args: ReadonlyArray<string>, prefix: string): void {
	const log_path = stamp_file.stamp_path(prefix, process.cwd(), '.log')
	const result = detached_launch.launch(
		{
			argv: argv(script, args),
			cwd: process.cwd(),
			log_path,
			env: run_ship_lap.environment(HOLD_PARENT),
		},
		console.warn,
	)

	const state = result.kind === 'failed' ? result.note : `pid ${String(result.pid)}`

	console.warn(`run maintenance: ${result.kind} (${state}) — ${log_path}`)
}

async function label(issue: string): Promise<boolean> {
	const command = argv(LABEL_SCRIPT, [issue])
	const result = await execa(command.command, command.args, {
		reject: false,
		timeout: MS_PER_MINUTE,
	})

	if (result.exitCode === 0) return true

	console.warn(
		`run label: ${result.timedOut ? '60s timeout' : 'failed'}; retry queued for ${session_cite.issue(issue)}`,
	)
	background(LABEL_SCRIPT, [issue, '--retry'], `josh-run-label-retry-${issue}-`)

	return false
}

// The removal's counterpart of `label`'s queued retry: `run-label-main.ts --unmark` strips the label
// unless a run of the issue holds this tree again.
function unmark_retry(issue: string): void {
	background(LABEL_SCRIPT, [issue, '--unmark'], `josh-run-unmark-retry-${issue}-`)
}

function sweep(): void {
	background(SWEEP_SCRIPT, [], 'josh-run-sweep-')
}

// A handed-off fullrun lane has no `backlogrun` parent: this collects its merge once its child is gone.
function collect_handoff(issue: string): void {
	background(COLLECT_SCRIPT, [issue], `josh-run-handoff-collect-${issue}-`)
}

const run_maintenance = { collect_handoff, label, sweep, unmark_retry }

export { run_maintenance }
