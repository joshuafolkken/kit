#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { run_handoff_collect } from './run-handoff-collect'

// The detached collector `run:handoff` launches for a fullrun child in its lane (`run-maintenance.ts`
// → `collect_handoff`). Its one argument is the issue number.
const [issue] = cli_entry.command_arguments()

if (issue !== undefined && cli_entry.is_main(import.meta.url)) {
	await run_handoff_collect.collect(issue)
}
