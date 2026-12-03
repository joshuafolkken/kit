import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, rm } from 'node:fs'
import { constants, enableCompileCache } from 'node:module'
import path from 'node:path'
import { hook_bundle_stamp } from '#scripts/build/hook-bundle-stamp'

// Node's compile cache for kit's built commands: a launch of `dist/` keeps the V8 code of the modules it
// compiled, so the next launch — and a worker thread it starts, which compiles the same graph again in
// its own isolate (`run-board-gather-worker.ts`) — reads it instead of compiling cold. The cache sits in
// the project's own `node_modules/.cache`, as the hooks' does (`scripts/hooks/run-hook.sh`), in a
// directory of the build it was made for: a rebuild names its chunks anew, so their entries would
// otherwise pile up beside the old ones; each launch deletes every other build's directory instead. A
// cache that cannot be read or written leaves the launch compiling as it would without one — Node's
// `enableCompileCache` never throws.

const CACHE_NAME = 'kit-josh-compile'
const ID_LENGTH = 16
// What each `dist` build writes last (`hook-bundle-stamp.ts`): its digest names the build.
const STAMPS = [
	path.join('dist', hook_bundle_stamp.STAMP_NAME),
	path.join('dist', 'commands', hook_bundle_stamp.STAMP_NAME),
]
const NODE_MODULES = `${path.sep}node_modules${path.sep}`
const { ENABLED } = constants.compileCacheStatus

// The project kit runs in: an installed package's own directory may be a read-only store link.
function project_root(package_directory: string): string {
	return package_directory.split(NODE_MODULES)[0] ?? package_directory
}

function cache_root(package_directory: string): string {
	return path.join(project_root(package_directory), 'node_modules', '.cache', CACHE_NAME)
}

// The build `dist/` holds, or none where a stamp cannot be read.
function build_id(package_directory: string): string | undefined {
	const hash = createHash('sha256')

	try {
		for (const stamp of STAMPS) hash.update(readFileSync(path.join(package_directory, stamp)))
	} catch {
		return undefined
	}

	return hash.digest('hex').slice(0, ID_LENGTH)
}

function left(): void {
	// A directory that cannot be deleted is left for the next launch.
}

// The build directories under `root`; none where it cannot be read.
function builds_in(root: string): Array<string> {
	try {
		return readdirSync(root)
	} catch {
		return []
	}
}

// Every other build's directory deleted off the launch's path.
function drop_others(root: string, kept: string): void {
	const names = builds_in(root).filter((name) => name !== kept)

	for (const name of names) rm(path.join(root, name), { recursive: true, force: true }, left)
}

// The compile cache enabled for this build in this thread. Where one was enabled already — by
// `NODE_COMPILE_CACHE`, as a hook's launch is (`run-hook.sh`) — or none could be, this build's
// directory is not the one in use, and no other is deleted. An older build's board still running
// writes its own directory again through each worker it starts; that costs a recompile, never a wrong
// result, and ends with that board.
function enable(package_directory: string): void {
	const id = build_id(package_directory)

	if (id === undefined) return
	const root = cache_root(package_directory)

	if (enableCompileCache(path.join(root, id)).status === ENABLED) drop_others(root, id)
}

const josh_compile_cache = { cache_root, enable }

export { josh_compile_cache }
