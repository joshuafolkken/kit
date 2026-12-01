#!/usr/bin/env tsx
import { worktree_seed } from './worktree-seed'

// The `josh worktree:seed` entry: warm the current worktree from the main checkout. Nothing imports
// this file, so it runs on load.
const outcome = worktree_seed.seed_worktree(process.cwd())

console.info(
	outcome === 'seeded'
		? 'worktree:seed — gate caches copied from the main checkout'
		: 'worktree:seed — not a linked worktree, nothing to seed',
)
