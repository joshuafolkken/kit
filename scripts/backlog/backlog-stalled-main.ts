#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { backlog_stalled_detect } from './backlog-stalled-detect'

// The `josh stop:stall-check` entry: the stall check the Stop hook starts in a detached process
// (`backlog-stalled-spawn.ts`), kept apart from `backlog-stalled-detect.ts` so a bundle carrying that
// module does not fire this guard. Best-effort and silent, as it is inside the hook.
if (cli_entry.is_main(import.meta.url)) {
	await backlog_stalled_detect.run_stall_check()
}
