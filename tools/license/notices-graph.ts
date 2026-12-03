import { existsSync, readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { ancestor_directories } from '#scripts/lib/ancestor-directories'
import { PACKAGE_JSON } from '#scripts/lib/package-manifest'
import { z } from 'zod'

// The installed packages a set of roots reaches, read off `node_modules` the way Node resolves them —
// no network and no lockfile parser. An optional dependency kept to one platform (its manifest names
// an `os`, `cpu` or `libc`, or it is not installed here) is never read: it is named by its parent's
// range instead, so the walk answers the same on every machine.

const NODE_MODULES = 'node_modules'
const DEPENDENCY_MAP = z.record(z.string(), z.string()).optional().catch(undefined)
const LICENSE_OBJECT = z.object({ type: z.string() })
const URL_OBJECT = z.object({ url: z.string() })
const MANIFEST_SCHEMA = z.object({
	name: z.string(),
	version: z.string(),
	license: z.union([z.string(), LICENSE_OBJECT]).optional().catch(undefined),
	licenses: z.array(LICENSE_OBJECT).optional().catch(undefined),
	repository: z.union([z.string(), URL_OBJECT]).optional().catch(undefined),
	homepage: z.string().optional().catch(undefined),
	dependencies: DEPENDENCY_MAP,
	optionalDependencies: DEPENDENCY_MAP,
	os: z.unknown().optional(),
	cpu: z.unknown().optional(),
	libc: z.unknown().optional(),
})

type Manifest = z.infer<typeof MANIFEST_SCHEMA>

interface Installed {
	directory: string
	manifest: Manifest
}

// An optional dependency kept to one platform, as its parent declares it.
interface PlatformPackage {
	name: string
	range: string
	parent: string
}

interface Closure {
	installed: Map<string, Installed>
	platform: Map<string, PlatformPackage>
}

// One dependency edge still to visit.
interface Step {
	from: string
	name: string
	range: string
	parent: string
	is_optional: boolean
}

function key_of(manifest: Pick<Manifest, 'name' | 'version'>): string {
	return `${manifest.name}@${manifest.version}`
}

function read_manifest(directory: string): Manifest {
	const text = readFileSync(path.join(directory, PACKAGE_JSON), 'utf8')

	return MANIFEST_SCHEMA.parse(JSON.parse(text))
}

function installed_path(directory: string, name: string): string {
	return path.join(directory, NODE_MODULES, name)
}

// The package `name` as Node resolves it from `from`: the nearest ancestor's `node_modules`.
function resolve(from: string, name: string): Installed | undefined {
	const base = ancestor_directories.nearest(from, (directory) =>
		existsSync(path.join(installed_path(directory, name), PACKAGE_JSON)),
	)
	if (base === undefined) return undefined
	const directory = realpathSync(installed_path(base, name))

	return { directory, manifest: read_manifest(directory) }
}

function is_platform_bound(manifest: Manifest): boolean {
	return manifest.os !== undefined || manifest.cpu !== undefined || manifest.libc !== undefined
}

// Sorted under one fixed locale whatever the machine's, so the order is the same everywhere.
function sorted_entries(map: Record<string, string> | undefined): Array<[string, string]> {
	return Object.entries(map ?? {}).toSorted(([left], [right]) => left.localeCompare(right, 'en'))
}

function edge_steps(
	found: Installed,
	map: Record<string, string> | undefined,
	is_optional: boolean,
): Array<Step> {
	const parent = key_of(found.manifest)

	return sorted_entries(map).map(([name, range]) => {
		return { from: found.directory, name, range, parent, is_optional }
	})
}

// The edges a package declares, its own dependencies before its optional ones, each sorted by name.
function steps_of(found: Installed): Array<Step> {
	const { dependencies, optionalDependencies: optional } = found.manifest

	return [...edge_steps(found, dependencies, false), ...edge_steps(found, optional, true)]
}

function missing(step: Step): Error {
	return new Error(`${step.name} is not installed (required by ${step.parent}) — run pnpm install`)
}

function add_platform(closure: Closure, step: Step): void {
	const key = `${step.name}@${step.range}`

	if (!closure.platform.has(key)) {
		closure.platform.set(key, { name: step.name, range: step.range, parent: step.parent })
	}
}

// The package a step reaches, or none for an optional one kept to a platform; a required one missing
// fails the walk.
function reached(step: Step): Installed | undefined {
	const found = resolve(step.from, step.name)

	if (found === undefined && !step.is_optional) throw missing(step)
	if (found === undefined || is_platform_bound(found.manifest)) return undefined

	return found
}

// The steps the package a step reaches leads on to: none when it is already listed or kept to a
// platform.
function visit(closure: Closure, step: Step): Array<Step> {
	const found = reached(step)

	if (found === undefined) {
		add_platform(closure, step)

		return []
	}

	const key = key_of(found.manifest)

	if (closure.installed.has(key)) return []
	closure.installed.set(key, found)

	return steps_of(found)
}

// Every package `roots` reaches from the project at `root_directory`, breadth first.
function walk(root_directory: string, roots: Record<string, string>): Closure {
	const closure: Closure = { installed: new Map(), platform: new Map() }
	const queue: Array<Step> = sorted_entries(roots).map(([name, range]) => ({
		from: root_directory,
		name,
		range,
		parent: PACKAGE_JSON,
		is_optional: false,
	}))

	for (let step = queue.shift(); step !== undefined; step = queue.shift()) {
		queue.push(...visit(closure, step))
	}

	return closure
}

const notices_graph = { key_of, read_manifest, walk }

export type { Closure, Installed, Manifest, PlatformPackage }
export { notices_graph }
