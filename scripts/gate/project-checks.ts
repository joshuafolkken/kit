import { existsSync, globSync } from 'node:fs'
import path from 'node:path'
import { find_local_bin_upwards } from '#scripts/build/local-bin'
import { doctor_consumer } from '#scripts/doctor/doctor-consumer'
import { own_formatter } from '#scripts/init/own-formatter'
import { project_profile } from '#scripts/init/project-profile'
import { ancestor_directories } from '#scripts/lib/ancestor-directories'
import { json_value } from '#scripts/lib/json-value'
import { package_manifest, type FormatScope } from '#scripts/lib/package-manifest'
import { NOT_USED_MARKER, SKIP_MARKER } from '#scripts/test/skip-marker'
import { z } from 'zod'

const IGNORED_DIRS = new Set([
	'node_modules',
	'.git',
	'.venv',
	'venv',
	'target',
	'dist',
	'build',
	'.svelte-kit',
])
// The extensions that enable a basic project's Prettier, and what its default `josh.format` formats.
const WEB_EXTENSIONS: ReadonlyArray<string> = ['html', 'css', 'js', 'jsx', 'mjs', 'cjs']
const WEB_FILES = `**/*.{${WEB_EXTENSIONS.join(',')}}`
const DEFAULT_FORMAT_SCOPE: FormatScope = 'auto'
const SCRIPT_FILES = '**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'
const TYPE_FILES = '**/*.{ts,tsx,mts,cts}'
const ESLINT_CONFIGS = [
	'eslint.config.js',
	'eslint.config.mjs',
	'eslint.config.cjs',
	'eslint.config.ts',
	'eslint.config.mts',
	'eslint.config.cts',
]
const OXLINT_CONFIGS = ['oxlint.config.ts']
const CSPELL_CONFIGS = [
	'cspell.config.yaml',
	'cspell.config.yml',
	'cspell.config.json',
	'cspell.config.js',
	'cspell.config.cjs',
	'cspell.config.mjs',
	'cspell.json',
	'cspell.yaml',
]
const TYPE_CONFIGS = ['tsconfig.json', 'jsconfig.json']
const TYPESCRIPT_PACKAGES = ['typescript']
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies']
const object_schema = z.record(z.string(), z.unknown())

function project_root(directory: string): string {
	return (
		ancestor_directories.nearest(directory, (candidate) =>
			existsSync(package_manifest.manifest_path(candidate)),
		) ?? directory
	)
}

// The kit repository itself rather than a consumer of it — the gate's and the detached ship's one
// answer to whether kit-only checks run.
function is_kit_repository(directory: string): boolean {
	return !doctor_consumer.is_kit_consumer(project_root(directory))
}

function is_ignored(entry: string): boolean {
	return entry.split(/[/\\]/u).some((part) => IGNORED_DIRS.has(part))
}

function has_files(directory: string, pattern: string): boolean {
	return globSync(pattern, { cwd: project_root(directory), exclude: is_ignored }).length > 0
}

function has_config(directory: string, names: ReadonlyArray<string>): boolean {
	return names.some((name) => existsSync(path.join(project_root(directory), name)))
}

function has_bin(directory: string, bin_name: string): boolean {
	return find_local_bin_upwards(directory, bin_name) !== undefined
}

// Whether a module in `directory` finds a `typescript`, whichever major: kit brings its own compiler
// API, so this alone says that a check reading TypeScript applies to the project. The package is looked
// for rather than resolved, since TypeScript 7 need not export an entry a `require` accepts. Ask it from
// the project's directories, never from kit's own: pnpm links the TypeScript of that compiler API there.
// `packages` is what counts as having it, any one of them.
function has_typescript(
	directory: string,
	packages: ReadonlyArray<string> = TYPESCRIPT_PACKAGES,
): boolean {
	return ancestor_directories.list(directory).some((candidate) =>
		packages.some((name) => {
			const installed = path.join(candidate, 'node_modules', name)

			return existsSync(package_manifest.manifest_path(installed))
		}),
	)
}

function josh_settings(manifest: unknown): unknown {
	return json_value.is_record(manifest) ? manifest['josh'] : undefined
}

function is_basic_manifest(manifest: unknown): boolean {
	const josh = josh_settings(manifest)
	if (!json_value.is_record(josh)) return false

	return project_profile.parse_profile(josh['profile']) === 'basic'
}

// A missing, unreadable or non-JSON manifest answers `undefined`; the shape is each caller's question.
function read_manifest(directory: string): unknown {
	return package_manifest.read_manifest_if_valid(project_root(directory), z.unknown())
}

function is_basic(directory: string): boolean {
	return is_basic_manifest(read_manifest(directory))
}

function is_declared(directory: string, package_name: string): boolean {
	const manifest = object_schema.safeParse(read_manifest(directory))
	if (!manifest.success) return false

	return DEPENDENCY_FIELDS.some((field) => {
		const dependencies = object_schema.safeParse(manifest.data[field])

		return dependencies.success && Object.hasOwn(dependencies.data, package_name)
	})
}

// A tool the manifest lists but `node_modules` lacks is a project that has not run `pnpm install`
// yet — typically right after `josh init` added it. Skipping it would pass a
// check the configuration asks for without running it, so only an undeclared tool is skipped; a
// declared one is run and fails until it is installed.
function missing_tool_reason(
	directory: string,
	package_name: string,
	bin_name: string,
): string | undefined {
	if (has_bin(directory, bin_name) || is_declared(directory, package_name)) return undefined

	return `${package_name} is not installed`
}

// Every skip reason here names a tool the project does not use — undeclared, or with no files or no
// configuration to read — so the notice says so (`NOT_USED_MARKER`).
function skip_notice(check: string, reason: string): string {
	return `josh ${check}: ${reason} ${SKIP_MARKER} ${check}, ${NOT_USED_MARKER}.`
}

// **A tool that ran clean beside a skipped one says that it ran.** A clean eslint prints nothing, so a
// `lint` whose Prettier was skipped read as nothing but a skip notice — the same output as a `lint`
// that ran neither — and the gate's verdict counted a check that linted the whole tree as skipped.
function ran_notice(check: string): string {
	return `josh ${check}: ran and reported no problems.`
}

// Shared by `josh check` and the gate's type-check step, so neither reaches `tsc` on a basic
// project that has nothing to type-check.
function type_check_skip_reason(directory: string): string | undefined {
	if (!is_basic(directory)) return undefined
	if (!has_files(directory, TYPE_FILES)) return 'no TypeScript files were found'
	if (!has_config(directory, TYPE_CONFIGS)) return 'no TypeScript configuration was found'

	return missing_tool_reason(directory, 'typescript', 'tsc')
}

// Shared by `josh lint`, `josh lint:related` and `josh format`, so a basic project without Web
// files — a Python or Rust project, which `josh init` gives no Prettier — or with a formatter of its
// own is skipped for the same reason by all three.
function prettier_skip_reason(directory: string): string | undefined {
	if (!is_basic(directory)) return undefined
	const formatter = own_formatter.find_config(project_root(directory))
	if (formatter !== undefined) return `${formatter} configures the project's own formatter`
	if (!has_files(directory, WEB_FILES)) return 'no HTML, CSS or JavaScript files were found'

	return missing_tool_reason(directory, 'prettier', 'prettier')
}

function format_scope(directory: string): FormatScope {
	const manifest = package_manifest.read_manifest_if_valid(
		project_root(directory),
		package_manifest.josh_schemas.format,
	)

	return manifest?.josh?.format ?? DEFAULT_FORMAT_SCOPE
}

function is_web_file(file_path: string): boolean {
	return WEB_EXTENSIONS.includes(path.extname(file_path).slice(1))
}

// Shared by `josh lint`, `josh lint:related` and `josh format`, so all three format the same files.
// A basic project's `josh.format: "auto"`, the default, keeps Prettier to the Web files that enabled
// it — the whole tree `.` becomes `WEB_FILES` — and `"all"` leaves Prettier's every file type. A list
// left with no Web file becomes `WEB_FILES` too, a superset: Prettier given no file reads stdin.
function prettier_targets(
	directory: string,
	targets: ReadonlyArray<string>,
): ReadonlyArray<string> {
	if (!is_basic(directory) || format_scope(directory) === 'all') return targets
	const web_targets = targets.filter((target) => is_web_file(target))

	return web_targets.length > 0 ? web_targets : [WEB_FILES]
}

// Shared by `josh lint`, `josh lint:related` and `josh format`, so a basic project without ESLint
// is skipped for the same reason by all three. An Oxlint configuration asks for linting as an ESLint
// one does.
function eslint_skip_reason(directory: string): string | undefined {
	if (!is_basic(directory)) return undefined
	if (!has_files(directory, SCRIPT_FILES)) return 'no JavaScript or TypeScript files were found'

	if (has_config(directory, OXLINT_CONFIGS)) {
		return missing_tool_reason(directory, 'oxlint', 'oxlint')
	}

	if (!has_config(directory, ESLINT_CONFIGS)) return 'no ESLint configuration was found'

	return missing_tool_reason(directory, 'eslint', 'eslint')
}

const project_checks = {
	CSPELL_CONFIGS,
	ESLINT_CONFIGS,
	OXLINT_CONFIGS,
	TYPE_FILES,
	WEB_FILES,
	eslint_skip_reason,
	has_bin,
	has_config,
	has_files,
	has_typescript,
	is_basic,
	is_declared,
	is_kit_repository,
	prettier_skip_reason,
	prettier_targets,
	project_root,
	ran_notice,
	read_manifest,
	skip_notice,
	type_check_skip_reason,
}

export { project_checks }
