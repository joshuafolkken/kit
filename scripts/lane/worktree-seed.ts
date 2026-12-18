import { existsSync } from 'node:fs'
import path from 'node:path'
import { hook_bundle_stamp } from '#scripts/build/hook-bundle-stamp'
import { repo_discovery } from '#scripts/discovery/repo-discovery'
import { doctor_consumer } from '#scripts/doctor/doctor-consumer'
import { buffered_process } from '#scripts/lib/buffered-process'
import { BUILD_TIMEOUT_MS } from '#scripts/lib/timeouts'
import { lane_cache } from './lane-cache'
import { lane_install } from './lane-install'

// Warming a producer's worktree (`.claude/worktrees/agent-*`) the way a lane is warmed at open.
//
// Claude Code creates that worktree itself, so `lane-open.ts` never sees it: it starts with an empty
// `node_modules` and no built `dist`. Its first `josh gate` then lints from a cold `.eslintcache`, and
// `run:board --serve` finds no browser bundle and shows only the splash (joshuafolkken/kit#9335). The
// producer's first step runs this once; it calls the lane's own `seed_caches` and `install_dependencies`
// (`--frozen-lockfile`), so what is copied and installed stays single-sourced, then builds `dist`.
// Best-effort like the lane's: it never throws, and a failed install or build is its outcome.

// In a consumer of kit (joshuafolkken/kit#9945) there is no kit `dist` to build — `pnpm build` would
// build the consumer's own app — so it installs only, and is prepared once its local `josh` bin exists.

type SeedOutcome =
	'not-a-linked-worktree' | 'ready' | 'prepared' | 'installed' | 'install-failed' | 'build-failed'

interface SeedResult {
	outcome: SeedOutcome
	// The failed install's or build's output; empty otherwise.
	output: string
}

const BUILD_ARGUMENTS = ['build']

function has_bin(worktree_root: string, name: string): boolean {
	return existsSync(path.join(worktree_root, 'node_modules', '.bin', name))
}

function is_prepared(worktree_root: string, is_consumer: boolean): boolean {
	if (is_consumer) return has_bin(worktree_root, 'josh')

	return has_bin(worktree_root, 'tsx') && hook_bundle_stamp.is_josh_fresh(worktree_root)
}

async function prepare(worktree_root: string): Promise<SeedResult> {
	const is_consumer = doctor_consumer.is_kit_consumer(worktree_root)

	if (is_prepared(worktree_root, is_consumer)) return { outcome: 'ready', output: '' }
	const install = await lane_install.install_dependencies(worktree_root)

	if (!install.is_installed) return { outcome: 'install-failed', output: install.output }
	if (is_consumer) return { outcome: 'installed', output: '' }
	const build = await buffered_process.run_buffered_process(BUILD_ARGUMENTS, {
		cwd: worktree_root,
		timeout_ms: BUILD_TIMEOUT_MS,
	})

	return buffered_process.is_process_failed(build)
		? { outcome: 'build-failed', output: build.output }
		: { outcome: 'prepared', output: '' }
}

async function seed_worktree(worktree_root: string): Promise<SeedResult> {
	const resolved = path.resolve(worktree_root)
	const main_root = repo_discovery.main_worktree(resolved)

	if (main_root === resolved) return { outcome: 'not-a-linked-worktree', output: '' }

	lane_cache.seed_caches(main_root, resolved)

	return await prepare(resolved)
}

const SUMMARIES: Readonly<Record<SeedOutcome, string>> = {
	'not-a-linked-worktree': 'worktree:seed — not a linked worktree, nothing to seed',
	ready: 'worktree:seed — gate caches copied; dependencies and dist were already in place',
	prepared:
		'worktree:seed — gate caches copied, dependencies installed (--frozen-lockfile) and dist built',
	installed:
		'worktree:seed — gate caches copied and dependencies installed (--frozen-lockfile); a kit consumer builds no dist',
	'install-failed':
		'worktree:seed — gate caches copied, but the dependency install failed; run `pnpm install --frozen-lockfile` here:',
	'build-failed':
		'worktree:seed — gate caches copied and dependencies installed, but the build failed; run `pnpm build` here:',
}

// The lines the entry prints for `result`: its summary, then a failure's output.
function report_lines(result: SeedResult): Array<string> {
	return result.output === ''
		? [SUMMARIES[result.outcome]]
		: [SUMMARIES[result.outcome], result.output]
}

const FAILED_SUFFIX = '-failed'

// The last line: whether a served board finds its browser bundle, read without fetching the page. A
// bundle left from before a failed install or build is an old one, so it is not reported as ready.
function bundle_line(result: SeedResult, bundle_path: string | undefined): string {
	if (bundle_path === undefined) {
		return 'board bundle: missing — `run:board --serve` would show only the splash'
	}

	if (result.outcome.endsWith(FAILED_SUFFIX)) {
		return `board bundle: stale (${bundle_path}) — not rebuilt, so \`run:board --serve\` would serve an old one`
	}

	return `board bundle: found (${bundle_path}) — \`run:board --serve\` can start here`
}

const worktree_seed = { bundle_line, report_lines, seed_worktree }

export type { SeedOutcome, SeedResult }
export { worktree_seed }
