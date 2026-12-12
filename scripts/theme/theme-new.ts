import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { json_format } from '#scripts/config-merge/json-format'
import { repo_discovery } from '#scripts/discovery/repo-discovery'
import { claude_plugin_config } from '#scripts/init/claude-plugin-config'
import { PACKAGE_DIR, package_path } from '#scripts/init/init-paths'
import { package_manifest } from '#scripts/lib/package-manifest'
import { package_with_version_schema } from '#scripts/lib/schemas'

// `theme:new <name>`: a new theme add-on repository, `josh-theme-<name>`, written beside the project's
// main checkout — the place `run:board` looks for one (`run-board-theme-addon-find.ts`). Its files come
// from `templates/theme/` (each `.template` suffix dropped, `gitignore` dotted), with kit's own version
// as the peer range, and its `.claude/settings.json` enables kit's theme authors' plugin alone.

type Values = Readonly<Record<string, string>>

const TEMPLATE_DIRECTORY = package_path(path.join('templates', 'theme'))
const TEMPLATE_SUFFIX = '.template'
const DOTTED = new Set(['gitignore'])
const NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/u
const PLACEHOLDER = /\{\{([A-Z_]+)\}\}/gu
const SETTINGS_FILE = path.join('.claude', 'settings.json')
const ARGV_OFFSET = 2
const OWNER_FALLBACK = 'OWNER'
const USAGE = 'usage: josh theme:new <name> [--kit <spec | tarball | directory>]'

// The range a theme made against this kit accepts: this minor and every later release, open-ended across
// majors.
function kit_range(version: string): string {
	const [, major = '1', minor = '0'] = /^(\d+)\.(\d+)/u.exec(version) ?? []

	return `>=${major}.${minor}.0`
}

// A local tarball or directory as a `file:` spec, absolute so it holds from the new repository; any
// other spec as given.
function kit_spec(spec: string): string {
	return existsSync(spec) ? `file:${path.resolve(spec)}` : spec
}

function values_for(name: string, spec?: string, owner: string = OWNER_FALLBACK): Values {
	const { version } = package_manifest.read_manifest(PACKAGE_DIR, package_with_version_schema)
	const range = kit_range(version)

	return {
		NAME: name,
		OWNER: owner,
		TITLE: name.toUpperCase(),
		KIT_RANGE: range,
		KIT_SPEC: spec === undefined ? range : kit_spec(spec),
	}
}

function render(template: string, values: Values): string {
	return template.replaceAll(PLACEHOLDER, (match, key: string) => values[key] ?? match)
}

function output_path(relative: string): string {
	const stripped = relative.slice(0, -TEMPLATE_SUFFIX.length)

	return DOTTED.has(stripped) ? `.${stripped}` : stripped
}

function template_files(): ReadonlyArray<string> {
	return readdirSync(TEMPLATE_DIRECTORY, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith(TEMPLATE_SUFFIX))
		.map((entry) => path.relative(TEMPLATE_DIRECTORY, path.join(entry.parentPath, entry.name)))
}

function write_file(file: string, content: string): void {
	mkdirSync(path.dirname(file), { recursive: true })
	writeFileSync(file, content)
}

function settings_text(): string {
	const { plugin_settings, THEME_PLUGIN_ID } = claude_plugin_config

	return json_format.format_json(plugin_settings(THEME_PLUGIN_ID))
}

function generate(destination: string, values: Values): void {
	for (const relative of template_files()) {
		const template = readFileSync(path.join(TEMPLATE_DIRECTORY, relative), 'utf8')

		write_file(path.join(destination, output_path(relative)), render(template, values))
	}

	write_file(path.join(destination, SETTINGS_FILE), settings_text())
}

function destination_for(name: string, root: string = process.cwd()): string {
	return path.join(path.dirname(repo_discovery.main_worktree(root)), `josh-theme-${name}`)
}

function fail(message: string): number {
	console.error(message)

	return 1
}

// The one name given, when it is a valid theme value, and the `--kit` spec if any.
function parsed(argv: ReadonlyArray<string>): { name: string; kit?: string } | undefined {
	const { positionals, values } = parseArgs({
		args: [...argv],
		allowPositionals: true,
		strict: true,
		options: { kit: { type: 'string' } },
	})
	const [name, ...rest] = positionals

	if (name === undefined || rest.length > 0 || !NAME_PATTERN.test(name)) return undefined

	return values.kit === undefined ? { name } : { name, kit: values.kit }
}

// The commands that take a repository just written at `directory` to its theme on the board, `name`
// its theme value; `docs/board-theme-authoring.md` → "Start from the template" lists the same.
function next_steps(name: string, directory: string): ReadonlyArray<string> {
	return [
		`cd ${directory}`,
		'pnpm install',
		'pnpm build',
		'pnpm test',
		`pnpm josh run:board --theme ${name}`,
	]
}

// The GitHub owner of the project's `origin`, the owner of `repository.url`; without one the package
// carries a placeholder npm's trusted publishing rejects, so say so.
function origin_owner(root: string | undefined): string {
	const owner = repo_discovery.resolve_current_owner(
		repo_discovery.main_worktree(root ?? process.cwd()),
	)

	if (owner === undefined) {
		console.warn(
			`theme:new: no GitHub origin found; set repository.url in package.json (${OWNER_FALLBACK})`,
		)
	}

	return owner ?? OWNER_FALLBACK
}

function main(
	argv: ReadonlyArray<string> = process.argv.slice(ARGV_OFFSET),
	root?: string,
): number {
	const options = parsed(argv)

	if (options === undefined) return fail(USAGE)
	const destination = destination_for(options.name, root)

	if (existsSync(destination)) return fail(`theme:new: ${destination} already exists`)

	generate(destination, values_for(options.name, options.kit, origin_owner(root)))
	console.info(
		[
			`theme:new: josh-theme-${options.name} written to ${destination}. Next:`,
			...next_steps(options.name, destination).map((step) => `  ${step}`),
		].join('\n'),
	)

	return 0
}

function run(): void {
	process.exitCode = main()
}

const theme_new = {
	destination_for,
	generate,
	kit_range,
	next_steps,
	kit_spec,
	main,
	output_path,
	render,
	values_for,
}

if (process.argv[1] === fileURLToPath(import.meta.url)) run()

export { theme_new }
