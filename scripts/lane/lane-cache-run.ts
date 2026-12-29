import { statSync } from 'node:fs'
import path from 'node:path'
import { file_reader } from '#scripts/lib/read-file'
import { lane_cache } from './lane-cache'
import { lane_registry } from './lane-registry'

const LOCKFILE = 'pnpm-lock.yaml'

async function resolve_main_root(): Promise<string | undefined> {
	try {
		return await lane_registry.main_repository_root()
	} catch {
		return undefined
	}
}

// A checkout on other dependencies writes entries the other side cannot reuse — eslint's config
// hash and the dependency guard reject them — so publishing there destroys a warm cache, and copying
// from there destroys this lane's own (joshuafolkken/kit#10099).
function is_same_lockfile(main_root: string, current_root: string): boolean {
	return (
		file_reader.read_optional(path.join(main_root, LOCKFILE)) ===
		file_reader.read_optional(path.join(current_root, LOCKFILE))
	)
}

function is_shared(main_root: string, current_root: string): boolean {
	if (path.resolve(current_root) === path.resolve(main_root)) return false

	return is_same_lockfile(main_root, current_root)
}

function modified_at(root: string, file: string): number | undefined {
	return statSync(path.join(root, file), { throwIfNoEntry: false })?.mtimeMs
}

// A main cache older than main's lockfile was written on the dependencies before it.
function is_outdated(main_root: string, cache_file: string): boolean {
	const cached_at = modified_at(main_root, cache_file)
	const locked_at = modified_at(main_root, LOCKFILE)

	return cached_at !== undefined && locked_at !== undefined && cached_at < locked_at
}

function refresh(main_root: string, current_root: string, cache_file: string): void {
	if (is_outdated(main_root, cache_file)) return

	lane_cache.sync_cache(main_root, current_root, cache_file)
}

// Compared again: main can take a dependency bump while the tool runs.
function publish(current_root: string, main_root: string, cache_file: string): void {
	if (!is_same_lockfile(main_root, current_root)) return

	lane_cache.sync_cache(current_root, main_root, cache_file)
}

// Each tool owns its cache for exactly its process lifetime (#2060): refresh immediately before it
// starts and publish in `finally` immediately after it settles. Other gate failures therefore cannot
// discard completed work, while the main checkout pays no copy or rewrite at all. Root discovery is
// best-effort too: a consumer outside Git still runs the requested tool without cache sharing.
async function run<T>(
	cache_file: string,
	work: () => Promise<T>,
	current_root: string = process.cwd(),
): Promise<T> {
	const main_root = await resolve_main_root()

	if (main_root === undefined || !is_shared(main_root, current_root)) return await work()

	refresh(main_root, current_root, cache_file)

	try {
		return await work()
	} finally {
		publish(current_root, main_root, cache_file)
	}
}

const lane_cache_run = { run }

export { lane_cache_run }
