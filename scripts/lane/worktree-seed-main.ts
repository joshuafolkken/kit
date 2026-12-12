#!/usr/bin/env tsx
import { run_board_serve_bundle } from '#scripts/run/board/serve/run-board-serve-bundle'
import { worktree_seed } from './worktree-seed'

// The `josh worktree:seed` entry: warm the current worktree from the main checkout, install and build
// it, and end on whether a served board finds its bundle. Nothing imports this file, so it runs on load.
const result = await worktree_seed.seed_worktree(process.cwd())

for (const line of worktree_seed.report_lines(result)) console.info(line)

const bundle = await run_board_serve_bundle.bundle_of()

console.info(worktree_seed.bundle_line(result, bundle?.path))
