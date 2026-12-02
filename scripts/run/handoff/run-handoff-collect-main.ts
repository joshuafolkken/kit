#!/usr/bin/env tsx
import { fileURLToPath } from 'node:url'
import { run_handoff_collect } from './run-handoff-collect'

// The detached collector `run:handoff` launches for a fullrun child in its lane (`run-maintenance.ts`
// → `collect_handoff`). Its one argument is the issue number.
const [, script, issue] = process.argv

if (issue !== undefined && script === fileURLToPath(import.meta.url)) {
	await run_handoff_collect.collect(issue)
}
