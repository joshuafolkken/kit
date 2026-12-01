import path from 'node:path'
import { repo_discovery } from '#scripts/discovery/repo-discovery'
import { lane_cache } from './lane-cache'

// Warming a producer's worktree (`.claude/worktrees/agent-*`) the way a lane is warmed at open.
//
// Claude Code creates that worktree itself, so `lane-open.ts` never sees it and its first
// `josh gate` lints from a cold `.eslintcache` — minutes against well under a minute warm. The
// producer's first step runs this once; it calls the lane's own `seed_caches`, so what is copied and
// how keys are rebased stay single-sourced. Best-effort like the lane's: it never throws.

type SeedOutcome = 'seeded' | 'not-a-linked-worktree'

function seed_worktree(worktree_root: string): SeedOutcome {
	const resolved = path.resolve(worktree_root)
	const main_root = repo_discovery.main_worktree(resolved)

	if (main_root === resolved) return 'not-a-linked-worktree'

	lane_cache.seed_caches(main_root, resolved)

	return 'seeded'
}

const worktree_seed = { seed_worktree }

export type { SeedOutcome }
export { worktree_seed }
