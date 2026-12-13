import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	statSync,
	writeFileSync,
} from 'node:fs'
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

interface Options {
	name: string
	kit: string | undefined
	scope: string | undefined
}

const TEMPLATE_DIRECTORY = package_path(path.join('templates', 'theme'))
const TEMPLATE_SUFFIX = '.template'
const DOTTED = new Set(['gitignore'])
const NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/u
const SCOPE_PATTERN = /^@[a-z0-9][a-z0-9-._]*$/u
const PLACEHOLDER = /\{\{([A-Z_]+)\}\}/gu
const SETTINGS_FILE = path.join('.claude', 'settings.json')
// A kit tarball is copied here and installed by a relative `file:` spec, so the repository holds no
// absolute path of this machine; `templates/theme/gitignore.template` keeps it out of git.
const PACK_DIRECTORY = '.kit'
const TARBALL_SUFFIX = '.tgz'
const ARGV_OFFSET = 2
const OWNER_FALLBACK = 'OWNER'
const USAGE = 'usage: josh theme:new <name> [--scope <@scope>] [--kit <spec | tarball | directory>]'

// The range a theme made against this kit accepts: this minor and every later release, open-ended across
// majors.
function kit_range(version: string): string {
	const [, major = '1', minor = '0'] = /^(\d+)\.(\d+)/u.exec(version) ?? []

	return `>=${major}.${minor}.0`
}

function is_tarball(spec: string): boolean {
	return spec.endsWith(TARBALL_SUFFIX) && existsSync(spec) && statSync(spec).isFile()
}

// A local tarball as a `file:` spec relative to the new repository, which `copy_pack` fills; a local
// directory as an absolute `file:` spec; any other spec as given.
function kit_spec(spec: string): string {
	if (is_tarball(spec)) return `file:./${PACK_DIRECTORY}/${path.basename(spec)}`

	return existsSync(spec) ? `file:${path.resolve(spec)}` : spec
}

// The package name: unscoped by default, `<scope>/josh-theme-<name>` with `--scope`, the name our own
// themes publish under (`docs/board-theme-authoring.md` → "Publish to npm").
function package_name(name: string, scope?: string): string {
	return scope === undefined ? `josh-theme-${name}` : `${scope}/josh-theme-${name}`
}

function values_for(
	name: string,
	spec?: string,
	owner: string = OWNER_FALLBACK,
	scope?: string,
): Values {
	const { version } = package_manifest.read_manifest(PACKAGE_DIR, package_with_version_schema)
	const range = kit_range(version)

	return {
		NAME: name,
		PACKAGE: package_name(name, scope),
		OWNER: owner,
		TITLE: name.toUpperCase(),
		KIT_RANGE: range,
		KIT_SPEC: spec === undefined ? range : kit_spec(spec),
	}
}

function copy_pack(destination: string, spec: string | undefined): void {
	if (spec === undefined || !is_tarball(spec)) return
	const directory = path.join(destination, PACK_DIRECTORY)

	mkdirSync(directory, { recursive: true })
	copyFileSync(spec, path.join(directory, path.basename(spec)))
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

function is_valid_name(name: string | undefined, rest: ReadonlyArray<string>): name is string {
	return name !== undefined && rest.length === 0 && NAME_PATTERN.test(name)
}

function is_valid_scope(scope: string | undefined): boolean {
	return scope === undefined || SCOPE_PATTERN.test(scope)
}

// The one name given, when it is a valid theme value, and the `--kit` spec and `--scope` if any.
function parsed(argv: ReadonlyArray<string>): Options | undefined {
	const { positionals, values } = parseArgs({
		args: [...argv],
		allowPositionals: true,
		strict: true,
		options: { kit: { type: 'string' }, scope: { type: 'string' } },
	})
	const [name, ...rest] = positionals

	if (!is_valid_name(name, rest) || !is_valid_scope(values.scope)) return undefined

	return { name, kit: values.kit, scope: values.scope }
}

// The one line that takes a repository just written at `directory` to its first commit: install, then
// `josh start` — git init, kit's full tooling and the first commit, then the public GitHub repository
// (`josh start --yes` refuses to plan that repository without `--github`: `start-plan.ts`
// `github_consent`). `josh theme:launch` publishes it later. `docs/board-theme-authoring.md` → "Start
// from the template" lists the same.
function next_steps(directory: string): ReadonlyArray<string> {
	return [
		`cd ${directory} && pnpm install && pnpm josh start --yes --github --public --profile full`,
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

	const { name, kit, scope } = options

	generate(destination, values_for(name, kit, origin_owner(root), scope))
	copy_pack(destination, kit)
	console.info(
		[
			`theme:new: ${package_name(name, scope)} written to ${destination}. Next:`,
			...next_steps(destination).map((step) => `  ${step}`),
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
	package_name,
	render,
	values_for,
}

if (process.argv[1] === fileURLToPath(import.meta.url)) run()

export { theme_new }
