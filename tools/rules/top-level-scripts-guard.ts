import { readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// `scripts/` is grouped into domain subdirectories. A file placed directly
// under `scripts/` is what this guard forbids: flat files are hard to find, coarsen the changed-file
// scope, and inflate an agent's investigation reads. This rule lives in the kit-only `tools/`, a
// sibling of `scripts/` at the repository root. `scripts/run` carries the same rule one level down
// for its `run-*` command modules (`run_root_offenders`).
const SCRIPTS_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts')

// The extensions a top-level file would carry — every executable script is one of these. A stray
// `.md` or `.json` at the root is not what the layout is about, so it is not guarded.
const GUARDED_EXTENSIONS: ReadonlyArray<string> = ['.ts', '.sh']

// Files permitted directly under `scripts/`. Empty today — every script lives in a domain
// subdirectory — so a new top-level file is a mistake until someone adds it here with a reason.
const TOP_LEVEL_ALLOWLIST: ReadonlySet<string> = new Set<string>()

function is_guarded_file(name: string): boolean {
	return GUARDED_EXTENSIONS.some((extension) => name.endsWith(extension))
}

// The guarded top-level names that are not allowlisted. Kept pure over a plain listing so its own
// unit test can exercise it without touching the filesystem.
function top_level_offenders(
	entries: ReadonlyArray<string>,
	allowlist: ReadonlySet<string> = TOP_LEVEL_ALLOWLIST,
): Array<string> {
	return entries.filter((name) => is_guarded_file(name) && !allowlist.has(name))
}

// The real names sitting directly under `scripts/<directory>`, files only — subdirectories are the
// whole point of the layout, so they are never offenders.
function read_top_level_entries(directory = ''): Array<string> {
	return readdirSync(path.join(SCRIPTS_ROOT, directory), { withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => entry.name)
}

// `scripts/run` groups its `run-*` command modules into one subdirectory per command; a `run-*` file
// directly under it is the flat listing joshuafolkken/kit#9556 took apart.
const RUN_COMMAND_PREFIX = 'run-'

function run_root_offenders(entries: ReadonlyArray<string>): Array<string> {
	return entries.filter((name) => name.startsWith(RUN_COMMAND_PREFIX))
}

const top_level_scripts_guard = {
	top_level_offenders,
	read_top_level_entries,
	run_root_offenders,
}

export { top_level_scripts_guard }
