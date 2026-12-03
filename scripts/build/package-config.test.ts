import { existsSync, readFileSync } from 'node:fs'
import { package_path } from '#scripts/init/init-paths'
import { yaml_config_fixture } from '#scripts/lib/yaml-config-fixture'
import { getFileInfo } from 'prettier'
import { describe, expect, it } from 'vitest'
import { PUBLIC_LIBRARIES } from './build-library'

interface PackageJson {
	description?: string
	keywords?: Array<string>
	files?: Array<string>
	bin?: Record<string, string>
	exports?: Record<string, unknown>
	pnpm?: {
		overrides?: Record<string, string>
		onlyBuiltDependencies?: Array<string>
	}
	scripts?: Record<string, string>
}

interface WorkspaceYaml {
	allowBuilds?: Record<string, boolean>
	trustLockfile?: boolean
}

// Resolved from the package root, like load_workspace below, so both readers keep reading the
// files they name no matter which directory the runner was started in.
function load_manifest(): PackageJson {
	const content = readFileSync(package_path('package.json'), 'utf8')

	return JSON.parse(content) as PackageJson
}

const WORKSPACE_CONFIG = 'pnpm-workspace.yaml'

function load_workspace(): WorkspaceYaml {
	return yaml_config_fixture.load_yaml_config(WORKSPACE_CONFIG) as WorkspaceYaml
}

function extract_top_directory(file_path: string): string {
	return file_path.replace(/^\.\//u, '').split('/', 1)[0] ?? ''
}

function extract_string_paths(value: unknown): Array<string> {
	if (typeof value === 'string') return [value]
	if (value === null || typeof value !== 'object') return []

	return Object.values(value as Record<string, unknown>).filter(
		(nested): nested is string => typeof nested === 'string',
	)
}

function collect_export_directories(exports_map: Record<string, unknown>): Array<string> {
	const directories = new Set<string>()

	for (const value of Object.values(exports_map)) {
		for (const file_path of extract_string_paths(value)) {
			directories.add(extract_top_directory(file_path))
		}
	}

	return [...directories].filter(Boolean)
}

const RUNTIME_DIRS = [
	'scripts',
	'prompts',
	'templates',
	'eslint',
	'prettier',
	'tsconfig',
	'cspell',
	'lefthook',
	'.github',
] as const

const PRETTIER_IGNORE = '.prettierignore'

const AI_COPY_ROOT_FILES = [
	'CLAUDE.md',
	'AGENTS.md',
	'GEMINI.md',
	'CODE_OF_CONDUCT.md',
	'SECURITY.md',
	'.cursorrules',
	'.coderabbit.yaml',
	'.gitattributes',
	'.mcp.json',
	PRETTIER_IGNORE,
	WORKSPACE_CONFIG,
	'tsconfig.sonar.json',
] as const

const README_PRODUCT = 'Claude Code and Codex'
const ADDED_KEYWORDS = ['automation', 'backlogrun', 'github-issues'] as const

// joshuafolkken/kit#5146: npm shows the description first, so it names the product the README
// opens with, rather than the formatting and lint configuration that comes with it.
describe('package.json description', () => {
	const { description } = load_manifest()
	const readme = readFileSync(package_path('README.md'), 'utf8')

	it('names the product the README opens with', () => {
		expect(readme).toContain(`The hand-off kit for ${README_PRODUCT}.`)
		expect(description).toContain(`Hand-off kit for ${README_PRODUCT}`)
		expect(description).toContain('backlogrun')
	})
})

describe('package.json keywords', () => {
	const keywords = load_manifest().keywords ?? []

	it('includes the backlogrun keywords', () => {
		expect(keywords).toEqual(expect.arrayContaining([...ADDED_KEYWORDS]))
	})

	it('keeps the keywords in alphabetical order', () => {
		expect(keywords).toEqual(keywords.toSorted((left, right) => left.localeCompare(right)))
	})
})

describe('package.json files field', () => {
	const manifest = load_manifest()
	const files = manifest.files ?? []

	it('is defined as an array', () => {
		expect(Array.isArray(manifest.files)).toBe(true)
	})

	it('includes all runtime directories', () => {
		expect(files).toEqual(expect.arrayContaining([...RUNTIME_DIRS]))
	})

	it('includes all AI-copy root files', () => {
		expect(files).toEqual(expect.arrayContaining([...AI_COPY_ROOT_FILES]))
	})

	it('covers every exports directory', () => {
		const export_directories = collect_export_directories(manifest.exports ?? {})

		for (const directory of export_directories) {
			expect(files).toContain(directory)
		}
	})

	it('covers the bin script directory', () => {
		const bin_directories = Object.values(manifest.bin ?? {}).map((file_path) =>
			extract_top_directory(file_path),
		)

		for (const directory of bin_directories) {
			expect(files).toContain(directory)
		}
	})

	it('excludes TypeScript test files via negation pattern', () => {
		expect(files).toContain('!**/*.test.ts')
	})

	it('excludes TypeScript spec files via negation pattern', () => {
		expect(files).toContain('!**/*.spec.ts')
	})
})

// The board-theme skill builds kit's own `run:board` themes, so it stays out of the package (#8393).
describe('package.json files field kit-only skills', () => {
	it('keeps the board-theme skill out of the package', () => {
		expect(load_manifest().files).toContain('!.claude/skills/board-theme')
	})
})

// The agents ship as a directory, so a new definition needs no list entry (joshuafolkken/kit#7757).
describe('package.json files field agent definitions', () => {
	it.each(['investigator', 'producer'])('ships the %s agent definition', (name) => {
		expect(load_manifest().files).toContain('.claude/agents')
		expect(existsSync(package_path(`.claude/agents/${name}.md`))).toBe(true)
	})
})

describe('pnpm-workspace.yaml built-dependency lists', () => {
	const workspace = load_workspace()
	const allow_builds = workspace.allowBuilds ?? {}

	it('allows native builds required by this project', () => {
		expect(allow_builds).toMatchObject({ esbuild: true, lefthook: true, 'unrs-resolver': true })
	})

	it('blocks kit postinstall to prevent lefthook-not-found errors in CI', () => {
		expect(allow_builds['@joshuafolkken/kit']).toBe(false)
	})

	it('package.json does not duplicate onlyBuiltDependencies', () => {
		const manifest = load_manifest()

		expect(manifest.pnpm?.onlyBuiltDependencies).toBeUndefined()
	})

	it('trusts the committed lockfile so pnpm 11.5 supply-chain re-check does not break CI', () => {
		// Synced to consumers; skips the install-time re-verification that fails on clean CI
		// boxes lacking auth for private @joshuafolkken/* GitHub Packages (false URL mismatch).
		expect(workspace.trustLockfile).toBe(true)
	})
})

const TEST_FILENAME_EXPORT_KEY = './eslint/test-filename'
const TEST_FILENAME_EXPORT_TARGET = './eslint/rules/test-filename.js'
const SOURCE_ROOT = '.'
const DIST_ROOT = './dist'
// Every barrel a consumer imports: the hand-written ones ship from source, the public libraries from
// the `dist/` output `pnpm build` writes.
const BARREL_EXPORTS: ReadonlyArray<[string, string]> = [
	...['env', 'ports', 'prettier'].map((name): [string, string] => [name, SOURCE_ROOT]),
	...PUBLIC_LIBRARIES.map((name): [string, string] => [name, DIST_ROOT]),
]

describe('package.json exports', () => {
	const manifest = load_manifest()
	const exports_map = manifest.exports ?? {}

	it('exposes the generic test-filename rule building blocks for consumers (issue #626)', () => {
		expect(exports_map[TEST_FILENAME_EXPORT_KEY]).toBe(TEST_FILENAME_EXPORT_TARGET)
	})

	it('points the test-filename export at a file that exists on disk', () => {
		expect(existsSync(package_path(TEST_FILENAME_EXPORT_TARGET))).toBe(true)
	})

	it.each(BARREL_EXPORTS)('exposes ./%s from %s', (name: string, root: string) => {
		expect(exports_map[`./${name}`]).toEqual({
			types: `${root}/${name}/index.d.ts`,
			default: `${root}/${name}/index.js`,
		})
	})

	// `dist/` is gitignored and `publish.yml` installs with `--ignore-scripts`, so a dist-backed
	// export ships only if `prepack` builds it. One the build skips resolves to a file that was never
	// written, and the consumer's import throws ERR_MODULE_NOT_FOUND (joshuafolkken/kit#844).
	it('builds every dist-backed export as a public library', () => {
		const distribution_exports = Object.entries(exports_map)
			.filter(([, target]) =>
				extract_string_paths(target).some((file) => file.startsWith(DIST_ROOT)),
			)
			.map(([key]) => key.replace(/^\.\//u, ''))

		expect(new Set(distribution_exports)).toEqual(new Set(PUBLIC_LIBRARIES))
	})
})

describe('package.json scripts', () => {
	const manifest = load_manifest()
	const scripts = manifest.scripts ?? {}

	it('exposes josh as the unified CLI entry point', () => {
		expect(scripts['josh']).toBe(
			'node --disable-warning=ExperimentalWarning tools/josh/josh-ready.ts',
		)
	})

	it('does not expose audit:security as a standalone script', () => {
		expect(scripts['audit:security']).toBeUndefined()
	})

	it('does not use redundant pnpm run prefix in scripts', () => {
		const has_pnpm_run = Object.values(scripts).some((cmd) => /pnpm run [a-z]/u.test(cmd))

		expect(has_pnpm_run).toBe(false)
	})

	it('does not install a project-pinned bin shim on postinstall', () => {
		expect(scripts['postinstall'] ?? '').not.toContain('install-bin')
	})

	it('installs lefthook git hooks via prepare for contributors', () => {
		expect(scripts['prepare']).toContain('lefthook install')
	})

	it('does not run lefthook on postinstall so global and consumer installs do not abort', () => {
		// lefthook requires a git repo; running it on postinstall fails (exit 128)
		// during `pnpm add -g` and consumer installs, which run outside any git repo.
		expect(scripts['postinstall'] ?? '').not.toContain('lefthook')
	})
})

const RANGE_GUARD_SCRIPT = 'publishable-range-check'
const BUILD_ENTRY = 'node --import tsx scripts/build/build.ts'
const BUILD_CALL = 'pnpm build'

describe('package.json prepack', () => {
	const scripts = load_manifest().scripts ?? {}
	const prepack = scripts['prepack'] ?? ''

	// joshuafolkken/kit#3324: one entry runs every build step, instead of a `tsx` launch per step.
	it('builds through the single build entry', () => {
		expect(scripts['build']).toBe(BUILD_ENTRY)
		expect(prepack).toContain(BUILD_CALL)
	})

	// joshuafolkken/kit#2885: the build steps are defined once, in `build`; a copied list in
	// `prepack` drifts the moment only one of the two is edited.
	it('calls the build script rather than copying its steps', () => {
		expect(prepack).not.toContain(BUILD_ENTRY)
	})

	it('gates packing on every published dependency range still resolving', () => {
		expect(prepack).toContain(RANGE_GUARD_SCRIPT)
	})

	// The guard has to run before the build: a range no consumer can resolve makes the published
	// package uninstallable (#742), so there is nothing worth building past that point.
	it('runs the range guard before the build', () => {
		expect(prepack.indexOf(RANGE_GUARD_SCRIPT)).toBeLessThan(prepack.indexOf(BUILD_CALL))
	})
})

describe('package.json bin', () => {
	const manifest = load_manifest()

	it('points josh at the compiled, project-independent bin', () => {
		expect(manifest.bin?.['josh']).toBe('dist/josh.js')
	})
})

const CLAUDE_DIRECTORY = '.claude/'

function prettier_reincluded_claude_paths(): Array<string> {
	const content = readFileSync(package_path(PRETTIER_IGNORE), 'utf8')

	return content
		.split('\n')
		.filter((line) => line.startsWith(`!${CLAUDE_DIRECTORY}`))
		.map((line) => line.slice(1).replace(/\/$/u, ''))
}

// joshuafolkken/kit#3325: `.prettierignore` leaves `.claude/` out except for what the package
// ships, so the distributed skills and settings are format-checked while local runtime state is
// not. The re-included paths are the `files` entries under `.claude/`; a path added to one list
// alone is either shipped unchecked or checked without being shipped.
describe('.prettierignore distributed .claude paths', () => {
	const shipped = (load_manifest().files ?? []).filter((entry) =>
		entry.startsWith(CLAUDE_DIRECTORY),
	)

	it('re-includes exactly the .claude paths the package ships', () => {
		expect(new Set(prettier_reincluded_claude_paths())).toEqual(new Set(shipped))
	})
})

async function is_prettier_ignored(file_path: string): Promise<boolean> {
	const info = await getFileInfo(package_path(file_path), {
		ignorePath: package_path(PRETTIER_IGNORE),
	})

	return info.ignored
}

// The skills' Markdown stays out because Prettier pads every table column and pushes the skills
// past their byte budgets; the shipped JSON is checked (joshuafolkken/kit#3325).
describe('.prettierignore .claude coverage', () => {
	it.each(['.claude/settings.json', '.claude/.claude-plugin/plugin.json'])(
		'checks the shipped %s',
		async (file_path) => {
			expect(await is_prettier_ignored(file_path)).toBe(false)
		},
	)

	it.each([
		'.claude/skills/workflow-commands/SKILL.md',
		'.claude/agents/investigator.md',
		'.claude/agents/producer.md',
		'.claude/tmp/handoff-3261.json',
	])('leaves %s out', async (file_path) => {
		expect(await is_prettier_ignored(file_path)).toBe(true)
	})
})
