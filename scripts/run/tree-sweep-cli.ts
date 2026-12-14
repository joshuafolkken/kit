#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { tree_sweep_repo } from './tree-sweep-repo'

// `josh tree:sweep [--apply]` — lists the producer work trees under `.claude/worktrees/agent-*` with
// what may happen to each (`tree-sweep.ts` decides), and with `--apply` removes and prunes them
// (joshuafolkken/kit#9367; the git side is `tree-sweep-repo.ts`). Without the flag nothing is written.

const FAILURE_EXIT_CODE = 1
const APPLY_FLAG = '--apply'
const USAGE = `Usage: josh tree:sweep [${APPLY_FLAG}]`

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const is_applied = argv.join(' ') === APPLY_FLAG

	if (is_applied || argv.length === 0) return await tree_sweep_repo.sweep(is_applied)

	console.error(USAGE)

	return FAILURE_EXIT_CODE
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const tree_sweep_cli = { run }

if (cli_entry.is_main(import.meta.url)) await main(cli_entry.command_arguments())

export { tree_sweep_cli }
