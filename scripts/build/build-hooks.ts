import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { hook_bundle_stamp } from '#scripts/build/hook-bundle-stamp'
import { toolchain_inputs } from '#scripts/gate/toolchain-inputs'
import { atomic_write } from '#scripts/lib/atomic-write'
import {
	build,
	type OnLoadArgs,
	type OnResolveArgs,
	type OutputFile,
	type Plugin,
	type PluginBuild,
} from 'esbuild'

const BUILD_SCRIPT = fileURLToPath(import.meta.url)
const PACKAGE_DIR = path.join(path.dirname(BUILD_SCRIPT), '..', '..')
const OUT_DIR = path.join(PACKAGE_DIR, 'dist', 'hooks')
const { STAMP_NAME } = hook_bundle_stamp
const CHUNK_PREFIX = 'chunk-'
const STAGING_PREFIX = '.hooks-staging-'
// esbuild compiles a plugin filter as a Go regexp, which rejects the `u` flag.
// eslint-disable-next-line require-unicode-regexp
const ANY_PATH = /.*/
// A bare specifier: not relative, absolute, a `#scripts/*` subpath import or a `node:` built-in.
// eslint-disable-next-line require-unicode-regexp
const BARE_SPECIFIER = /^[^./#]/
const NODE_BUILTIN_PREFIX = 'node:'
const ENTRY_POINT_KIND = 'entry-point'
const SCOPE_PREFIX = '@'
const SCOPED_NAME_SEGMENTS = 2
const NODE_MODULES_SEGMENT = `${path.sep}node_modules${path.sep}`
// Adding a package here distributes its code, and that of everything it imports, inside kit's bundles:
// each must carry a license from `SHIPPED_LICENSES` (`tools/license/notices.test.ts`).
const INLINED_PACKAGES: ReadonlySet<string> = new Set(['execa', 'js-yaml', 'semver', 'zod'])
// The licenses a package inlined into a bundle or sent to the browser by `run:board --serve` may
// carry: permissive ones only. Any other (LGPL, GPL, MPL, none) keeps the package external, or waits
// for the owner's decision (`docs/maintainers/publishing.md` → "License decisions").
const SHIPPED_LICENSES: ReadonlySet<string> = new Set([
	'0BSD',
	'Apache-2.0',
	'BSD-2-Clause',
	'BSD-3-Clause',
	'ISC',
	'MIT',
	'PSF-2.0',
])

// Each Claude Code hook is bundled to its own `dist/hooks/<name>.js`, so a consumer (and kit itself)
// invokes `node dist/hooks/<name>.js` directly — no `pnpm` launch and no `tsx` re-spawn from the
// `dist/josh.js` dispatcher.
//
// **`splitting: true` is load-bearing, not an optimization.** Every hook module decides whether to
// run its main from `process.argv[1] === fileURLToPath(import.meta.url)`. A single-file bundle would
// collapse every imported module's `import.meta.url` to the one output path, so a call to one hook
// would fire the self-invoke of every other entry it carries — each reads stdin, and the second read
// gets an empty payload. Code splitting keeps every entry in its own file with its own
// `import.meta.url`, so only the file actually launched runs its main. The guards `pretool-guard`
// composes carry no self-invoke: theirs live in `*-main.ts` entries no module imports.
//
// **The flip side: an entry another entry imports loses its main**. Splitting
// moves a module two entries share into a chunk, so a launched hook whose own module is imported
// elsewhere becomes a re-export stub that runs nothing. Each launched hook is therefore a `*-cli.ts`
// file holding only the self-invoke, which no other module imports.
//
// Kit's internal `#scripts/*` graph is inlined. **The light dependencies every hook launch loads are
// inlined too** (`INLINED_PACKAGES`, with whatever they import): resolving and loading their module
// graphs file by file from node_modules was most of a bundle's import time on every tool call
// (joshuafolkken/kit#5641). The command bundles draw the same boundary (`build-commands.ts`), for
// the same reason. Every other bare dependency stays a runtime import the consumer resolves
// from kit's node_modules, exactly as the library bundles do — `typescript` alone would grow the
// bundles tenfold. No shebang banner is added: unlike `dist/josh.js` (the `bin.josh` entry, executed
// directly), a hook bundle is always launched as `node <path>`.
interface HookBundle {
	source: string
	out: string
}

// The settings.json hooks (the session-start audit provisioner among them) and the Codex input
// adapter — every hook a hook config launches, and nothing else.
const HOOK_BUNDLES: ReadonlyArray<HookBundle> = [
	{ source: 'scripts/hooks/codex-hook-adapter.ts', out: 'codex-hook-adapter' },
	{ source: 'scripts/hooks/pretool-guard-cli.ts', out: 'pretool-guard' },
	{ source: 'scripts/hooks/stop-guard.ts', out: 'stop-guard' },
	{ source: 'scripts/hooks/subagent-stop.ts', out: 'subagent-stop' },
	{ source: 'scripts/hooks/subagent-model-notice.ts', out: 'subagent-model-notice' },
	{ source: 'scripts/hooks/format-edited-cli.ts', out: 'format-edited' },
	{ source: 'scripts/josh/session-language-main.ts', out: 'session-lang' },
	{ source: 'scripts/hooks/session-resume-main.ts', out: 'session-resume' },
	{ source: 'scripts/security/security-audit-provision-main.ts', out: 'audit-provision' },
]

// Kit's own launch of those hooks (`scripts/hooks/run-hook.sh`): built beside them so a fresh build
// runs without TypeScript, and kept out of `HOOK_BUNDLES` because no hook config launches it.
const LAUNCH_GATE: HookBundle = { source: 'tools/hooks/hook-bundle-fast.ts', out: 'ready' }
// The resident pretool-guard daemon the launcher hands a call to (#6683), built the same way.
const HOOK_DAEMON: HookBundle = { source: 'tools/hooks/hook-daemon.ts', out: 'daemon' }

function entry_point(bundle: HookBundle): { in: string; out: string } {
	return { in: path.join(PACKAGE_DIR, bundle.source), out: bundle.out }
}

function outfile_for(bundle: HookBundle): string {
	return path.join(OUT_DIR, `${bundle.out}.js`)
}

// The output directory is flat (every entry and chunk sits at its top level), so a file whose name
// this build did not emit is a leftover of an earlier one.
function prune_stale_outputs(out_directory: string, outputs: ReadonlyArray<string>): void {
	const live = new Set([...outputs.map((output) => path.basename(output)), STAMP_NAME])

	for (const name of readdirSync(out_directory)) {
		if (!live.has(name)) rmSync(path.join(out_directory, name), { recursive: true, force: true })
	}
}

// **A module inlined into an entry keeps no self-invoke.** Its `import.meta.url` collapses to the
// entry's output path, so its guard would match `argv[1]` and its main would run beside the hook's:
// `stop-guard` ran `josh run:hold`'s, `josh notify`'s and `josh run:tidy`'s on every stop, and their
// stdout ahead of the envelope made the harness drop the refusal (joshuafolkken/kit#4123). Only the
// launched entry runs a main, so every other module's guard is built as `false` — the inline argv
// read or its `cli-entry.ts` form (joshuafolkken/kit#9557).
const SELF_INVOKE_GUARDS: ReadonlyArray<string> = [
	'process.argv[1] === fileURLToPath(import.meta.url)',
	'cli_entry.is_main(import.meta.url)',
]

type SourceTransform = (source: string, file_path: string) => string

function without_guards(source: string): string {
	let stripped = source

	for (const guard of SELF_INVOKE_GUARDS) stripped = stripped.replaceAll(guard, 'false')

	return stripped
}

function strip_guards(entries: ReadonlySet<string>): SourceTransform {
	return function strip(source: string, file_path: string): string {
		return entries.has(file_path) ? source : without_guards(source)
	}
}

function is_dependency_file(file_path: string): boolean {
	return file_path.includes(NODE_MODULES_SEGMENT)
}

function package_name(specifier: string): string {
	const segments = specifier.split('/')
	const length = specifier.startsWith(SCOPE_PREFIX) ? SCOPED_NAME_SEGMENTS : 1

	return segments.slice(0, length).join('/')
}

// An import inside node_modules belongs to an inlined package's graph — an external package is never
// loaded — so it is inlined with it. An entry point is never external: a Windows absolute path such as
// `C:\…` also reads as bare.
function is_external(args: OnResolveArgs): boolean {
	if (args.kind === ENTRY_POINT_KIND) return false
	if (args.path.startsWith(NODE_BUILTIN_PREFIX)) return true

	return !INLINED_PACKAGES.has(package_name(args.path)) && !is_dependency_file(args.importer)
}

function dependency_boundary(): Plugin {
	return {
		name: 'hook-dependency-boundary',
		setup(plugin_build: PluginBuild): void {
			plugin_build.onResolve({ filter: BARE_SPECIFIER }, function resolve(args: OnResolveArgs) {
				return is_external(args) ? { path: args.path, external: true } : undefined
			})
		},
	}
}

function record(sources: Map<string, Uint8Array>, file_path: string, contents: Uint8Array): void {
	if (!is_dependency_file(file_path)) sources.set(path.relative(PACKAGE_DIR, file_path), contents)
}

// Every first-party file the build loads is read here, so the stamp digests the exact bytes that were
// bundled — a source edited mid-build is recorded as what it was, and the next launch rebuilds it. An
// inlined dependency is loaded as esbuild reads it and left out of the record: the lockfile and pnpm's
// install record among the toolchain inputs already change with it, and every recorded input is
// stat-ed on every hook launch.
function source_recorder(sources: Map<string, Uint8Array>, transform: SourceTransform): Plugin {
	return {
		name: 'hook-source-recorder',
		setup(plugin_build: PluginBuild): void {
			plugin_build.onLoad({ filter: ANY_PATH, namespace: 'file' }, function load(args: OnLoadArgs) {
				const contents = readFileSync(args.path)
				const source = Buffer.from(contents).toString('utf8')

				record(sources, args.path, contents)

				return { contents: transform(source, args.path), loader: 'default' }
			})
		},
	}
}

// A file the build places: esbuild's output, or one drawn beside it (`build-board-web.ts`).
type Placed = Pick<OutputFile, 'path' | 'contents'>

function is_chunk(file: Placed): boolean {
	return path.basename(file.path).startsWith(CHUNK_PREFIX)
}

// Shared chunks first, then the entries that import them: an entry swapped in before its chunks
// would fail to load in a hook launched at that moment.
function is_chunk_first(left: Placed, right: Placed): number {
	return Number(is_chunk(right)) - Number(is_chunk(left))
}

// Each file is written into a private staging directory and renamed into place, so a hook never
// reads a half-written bundle and two builds running side by side never write one file at once.
function place(staging: string, target: string, contents: Uint8Array | string): void {
	atomic_write.replace_file(target, contents, { staging_directory: staging })
}

function place_build(out_directory: string, files: ReadonlyArray<Placed>, stamp: string): void {
	mkdirSync(out_directory, { recursive: true })
	const staging = mkdtempSync(path.join(path.dirname(out_directory), STAGING_PREFIX))

	try {
		for (const file of files.toSorted(is_chunk_first)) place(staging, file.path, file.contents)
		prune_stale_outputs(
			out_directory,
			files.map((file) => file.path),
		)
		place(staging, path.join(out_directory, STAMP_NAME), stamp)
	} finally {
		rmSync(staging, { recursive: true, force: true })
	}
}

// With `splitting: true` every build emits freshly hashed `chunk-*.js` files, so without a cleanup
// the chunks of every earlier build pile up beside the live ones and ship in any local pack.
// The cleanup runs after the new files are in place rather than emptying
// the directory first: this checkout's own settings.json launches `node dist/hooks/<name>.js` on
// every tool call, and an emptied directory would make a hook launched mid-build fail to load and its
// guard fail open. The source digest is placed last (`hook-bundle-stamp.ts`), so a launch only reads
// the bundles as fresh once every one of them is in place.
//
// This script is an input too: it rewrites what it loads, so an edit to it changes the bundles while
// every bundled source stays byte-identical. So is the toolchain (`toolchain-inputs.ts`): the manifest
// maps the `#scripts/*` imports esbuild resolves, and the lockfile pins esbuild itself.
function build_inputs(build_script: string = BUILD_SCRIPT): Map<string, Uint8Array> {
	const toolchain = toolchain_inputs.paths(PACKAGE_DIR)

	return new Map<string, Uint8Array>([
		[path.relative(PACKAGE_DIR, BUILD_SCRIPT), readFileSync(BUILD_SCRIPT)],
		[path.relative(PACKAGE_DIR, build_script), readFileSync(build_script)],
		...toolchain.map((input) => [input, readFileSync(path.join(PACKAGE_DIR, input))] as const),
	])
}

async function bundle_pass(
	bundles: ReadonlyArray<HookBundle>,
	is_split: boolean,
	sources: Map<string, Uint8Array>,
	out_directory: string,
): Promise<ReadonlyArray<OutputFile>> {
	const entry_points = bundles.map((bundle) => entry_point(bundle))
	const entries = new Set(entry_points.map((entry) => entry.in))
	const { outputFiles: files } = await build({
		absWorkingDir: PACKAGE_DIR,
		entryPoints: entry_points,
		outdir: out_directory,
		bundle: true,
		splitting: is_split,
		platform: 'node',
		format: 'esm',
		target: 'node22',
		write: false,
		plugins: [dependency_boundary(), source_recorder(sources, strip_guards(entries))],
	})

	return files
}

// The launch gates are built unsplit: a launch that read the previous `ready.js` would otherwise link
// chunks a background rebuild had just pruned, and fail open. Both passes share one stamp.
async function build_hooks(out_directory: string = OUT_DIR): Promise<void> {
	const sources = build_inputs()
	const passes = await Promise.all([
		bundle_pass(HOOK_BUNDLES, true, sources, out_directory),
		bundle_pass([LAUNCH_GATE, HOOK_DAEMON], false, sources, out_directory),
	])
	const files = passes.flat()
	const stamp = hook_bundle_stamp.stamp_text(
		sources,
		files.map((file) => file.path),
	)

	place_build(out_directory, files, stamp)
}

export type { HookBundle, Placed, SourceTransform }
export {
	build_hooks,
	build_inputs,
	dependency_boundary,
	place_build,
	source_recorder,
	strip_guards,
	HOOK_BUNDLES,
	INLINED_PACKAGES,
	OUT_DIR,
	outfile_for,
	package_name,
	SHIPPED_LICENSES,
	STAGING_PREFIX,
}
