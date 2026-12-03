// `run:handoff backlogrun` runs `josh backlogrun` as its own command, so it loads its `.env` and owns its
// output; its CLI module is an entry, never imported (`scripts/build/main-guard-boundary.test.ts`).

import { execa } from 'execa'

const FAILURE_EXIT_CODE = 1

// `josh backlogrun` with `argv`, its exit code (failure when it reports none).
async function josh_backlogrun(argv: ReadonlyArray<string>): Promise<number> {
	const result = await execa('pnpm', ['josh', 'backlogrun', ...argv], {
		stdio: 'inherit',
		reject: false,
	})

	return result.exitCode ?? FAILURE_EXIT_CODE
}

const run_handoff_backlogrun = { josh_backlogrun }

export { run_handoff_backlogrun }
