import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { init_logic } from './init-logic'

const PACKAGE_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

const GITIGNORE_DEST = '.gitignore'
const CI_YML_DEST = '.github/workflows/ci.yml'

describe('generate_eslint_config', () => {
	it('returns the vanilla config', () => {
		expect(init_logic.generate_eslint_config()).toContain('create_vanilla_config')
	})
})

describe('generate_prettier_config', () => {
	it('imports config from the package', () => {
		expect(init_logic.generate_prettier_config()).toContain("from '@joshuafolkken/kit/prettier'")
	})

	it('spreads config into export', () => {
		expect(init_logic.generate_prettier_config()).toContain('...config')
	})
})

describe('generate_lefthook_config', () => {
	it('references the vanilla yml', () => {
		expect(init_logic.generate_lefthook_config()).toContain('vanilla.yml')
	})
})

describe('generate_playwright_config', () => {
	it('imports defineConfig and devices from @playwright/test', () => {
		expect(init_logic.generate_playwright_config()).toContain("from '@playwright/test'")
	})

	it('includes DEV_PORT and PREVIEW_PORT constants', () => {
		const result = init_logic.generate_playwright_config()

		expect(result).toContain('DEV_PORT')
		expect(result).toContain('PREVIEW_PORT')
	})

	it('uses testMatch for .e2e.ts discovery instead of testDir', () => {
		const result = init_logic.generate_playwright_config()

		expect(result).toContain("testMatch: '**/*.e2e.{ts,js}'")
		expect(result).not.toContain("testDir: 'e2e'")
	})

	it('uses 120_000 as CI_TIMEOUT to cover build time inside webServer', () => {
		expect(init_logic.generate_playwright_config()).toContain('CI_TIMEOUT = 120_000')
	})

	it('runs build before preview in CI webServer command', () => {
		expect(init_logic.generate_playwright_config()).toContain(
			"command: web_server.script_command(['build', 'preview'])",
		)
	})

	// Regression guard for #784: the local branch shipped `reuseExistingServer: true`, so a consumer
	// ran E2E against whatever already held vite's default port. Both branches now read one flag.
	it('drives reuseExistingServer on both branches from the PLAYWRIGHT_REUSE_SERVER env var', () => {
		const result = init_logic.generate_playwright_config()

		expect(result).toContain(
			"const IS_REUSE_ENABLED = environment_flags.is_flag_enabled(process.env['PLAYWRIGHT_REUSE_SERVER'])",
		)
		expect(result).toContain('reuseExistingServer: IS_REUSE_ENABLED')
		expect(result).not.toContain('reuseExistingServer: false')
		expect(result).not.toContain('reuseExistingServer: true')
	})
})

// Regression guard for #775: a bare Boolean() read makes '0' and 'false' enable reuse. The
// predicate now resolves from `@joshuafolkken/kit/env` (#828) — the template already imports
// `@joshuafolkken/kit/ports`, so consumers resolve kit subpath imports — and shipping the shared
// module instead of an inline copy is what stops consumer configs from cloning a diverging set.
describe('generate_playwright_config - PLAYWRIGHT_REUSE_SERVER flag helper', () => {
	it('drops the bare Boolean() read of the env var', () => {
		expect(init_logic.generate_playwright_config()).not.toContain(
			"Boolean(process.env['PLAYWRIGHT_REUSE_SERVER'])",
		)
	})

	it('imports the shared flag vocabulary instead of declaring its own', () => {
		const result = init_logic.generate_playwright_config()

		expect(result).toContain("import { environment_flags } from '@joshuafolkken/kit/env'")
		expect(result).not.toContain('TRUTHY_FLAG_VALUES')
	})
})

// Regression guard for #777: CI needs the inverse predicate — set and not an explicit negative —
// so CI=woodpecker stays on the CI branch while CI=0 and CI=false do not.
describe('generate_playwright_config - CI detection helper', () => {
	it('drops the bare Boolean() read of the CI env var', () => {
		expect(init_logic.generate_playwright_config()).not.toContain("Boolean(process.env['CI'])")
	})

	it('reads CI through the shared inverse predicate', () => {
		const result = init_logic.generate_playwright_config()

		expect(result).toContain("const IS_CI = environment_flags.is_ci_enabled(process.env['CI'])")
		expect(result).not.toContain('FALSY_FLAG_VALUES')
	})
})

it.each([
	'scripts/gate/change-scope-action.integration.test.ts',
	'scripts/gate/path-glob.test.ts',
	'scripts/gate/toolchain-inputs.consumer.test.ts',
])('distributes the consumer regression test %s', (file) => {
	expect(init_logic.get_ai_copy_files()).toContain(file)
})

describe('get_ai_copy_files - AI and community files', () => {
	it('distributes the dependency-free action used by Sonar classification', () => {
		expect(init_logic.get_ai_copy_files()).toContain('.github/actions/change-scope/action.yml')
		expect(init_logic.get_ai_copy_files()).toContain('scripts/gate/change-scope-action.ts')
		expect(init_logic.get_ai_copy_files()).toContain('scripts/gate/toolchain-inputs.ts')
		expect(init_logic.get_ai_copy_files()).toContain('scripts/gate/path-glob.ts')
	})
	// CLAUDE.md is deliberately absent: since joshuafolkken/kit#1878 it is distributed by import, not
	// byte-copied (its own guard lives in init-logic.transform.test.ts).
	it('includes the AI markdown and community files it still byte-copies', () => {
		const result = init_logic.get_ai_copy_files()

		expect(result).not.toContain('CLAUDE.md')
		expect(result).toContain('AGENTS.md')
		expect(result).toContain('GEMINI.md')
		expect(result).toContain('CODE_OF_CONDUCT.md')
	})

	it('includes GitHub workflow and template files (except ci.yml mapping and the conditionally distributed publish.yml)', () => {
		const result = init_logic.get_ai_copy_files()

		expect(result).not.toContain(CI_YML_DEST)
		expect(result).toContain('.github/workflows/auto-tag.yml')
		expect(result).toContain('.github/workflows/production.yml')
		expect(result).not.toContain('.github/workflows/publish.yml')
		expect(result).toContain('.github/workflows/sonar-qube.yml')
		expect(result).toContain('.github/workflows/pr-classification.yml')
		expect(result).toContain('.github/pull_request_template.md')
		expect(result).toContain('.github/release.yml')
	})

	// kit's own `.github/dependabot.yml` groups its github-actions bumps; consumers receive the
	// ungrouped template instead (joshuafolkken/kit#4148).
	it('distributes dependabot.yml from its template, not as a byte-copy of kit file', () => {
		const destination = '.github/dependabot.yml'

		expect(init_logic.get_ai_copy_files()).not.toContain(destination)
		expect(init_logic.get_ai_copy_file_mappings()).toContainEqual({
			src: 'templates/dependabot.yml',
			dest: destination,
		})
	})
})

describe('distributed sonar-qube.yml workflow', () => {
	const SONAR_WORKFLOW_PATH = path.join(PACKAGE_ROOT, '.github', 'workflows', 'sonar-qube.yml')
	const SONAR_WORKFLOW_CONTENT = readFileSync(SONAR_WORKFLOW_PATH, 'utf8')

	// Regression guard: the scan must wait for the Quality Gate and fail a red gate. Without this
	// the scan only uploads results and never blocks a PR, silently merging findings into main.
	it('enforces the SonarCloud Quality Gate via sonar.qualitygate.wait', () => {
		expect(SONAR_WORKFLOW_CONTENT).toContain('sonar.qualitygate.wait=true')
	})
})

describe('get_ai_copy_files - dotfiles and config', () => {
	it('includes dotfiles and markdown files', () => {
		const result = init_logic.get_ai_copy_files()

		expect(result).toContain('.cursorrules')
		// Retired with kit #9566: CodeRabbit is no longer part of the review.
		expect(result).not.toContain('.coderabbit.yaml')
		expect(result).toContain('.gitattributes')
		expect(result).not.toContain(GITIGNORE_DEST)
		expect(result).toContain('.mcp.json')
		// Retired with kit #4023: no kit command read it, and `minimumReleaseAge` is the one window.
		expect(result).not.toContain('.ncurc.json')
		expect(result).toContain('.prettierignore')
		expect(result).toContain('SECURITY.md')
	})

	it('includes toolchain and sonar config files', () => {
		const result = init_logic.get_ai_copy_files()

		expect(result).toContain('pnpm-workspace.yaml')
		expect(result).toContain('tsconfig.sonar.json')
		expect(result).not.toContain('sonar-project.properties')
	})

	it('includes .claude/settings.json', () => {
		expect(init_logic.get_ai_copy_files()).toContain('.claude/settings.json')
	})

	// The subagent was withdrawn with the post-PR review model (joshuafolkken/kit#762): the
	// review now runs inline in the implementing session, so shipping an agent definition
	// nothing launches would leave consumers with a stale file that contradicts the docs.
	it('no longer distributes the code-reviewer subagent definition', () => {
		expect(init_logic.get_ai_copy_files()).not.toContain('.claude/agents/code-reviewer.md')
	})
})

describe('get_ai_copy_file_mappings', () => {
	it('excludes gitignore — it is union-merged, not byte-copied', () => {
		const result = init_logic.get_ai_copy_file_mappings()

		expect(result).not.toContainEqual({ src: 'templates/gitignore', dest: GITIGNORE_DEST })
	})

	it('includes ci.yml template mapping to .github/workflows/ci.yml', () => {
		const result = init_logic.get_ai_copy_file_mappings()

		expect(result).toContainEqual({
			src: 'templates/workflows/ci.yml',
			dest: CI_YML_DEST,
		})
	})

	it('does not duplicate gitignore in ai_copy_files', () => {
		expect(init_logic.get_ai_copy_files()).not.toContain(GITIGNORE_DEST)
	})
})

const RETIRED_SCRIPTS = [
	'lint',
	'lint:prettier',
	'lint:eslint',
	'format',
	'format:prettier',
	'format:eslint',
	'cspell',
	'cspell:dot',
	'test:unit',
	'test:e2e',
	'test',
	'lefthook:install',
	'lefthook:uninstall',
	'lefthook:commit',
	'lefthook:push',
	'main:sync',
	'main:merge',
	'latest',
	'latest:corepack',
	'latest:update',
	'check',
	'check:ci',
	'check:svelte',
	'check:svelte:ci',
]

describe('get_suggested_scripts', () => {
	it('returns only preinstall, prepare, and josh', () => {
		const result = init_logic.get_suggested_scripts()

		expect(Object.keys(result)).toHaveLength(3)
		expect(result).toHaveProperty('preinstall')
		expect(result).toHaveProperty('prepare')
		expect(result).toHaveProperty('josh')
	})

	it('does not include retired script keys', () => {
		const result = init_logic.get_suggested_scripts()

		for (const key of RETIRED_SCRIPTS) {
			expect(result).not.toHaveProperty(key)
		}
	})
})

// joshuafolkken/kit#4187: no consumer carries a retired script any longer, so one is the project's own.
describe('merge_package_scripts retired scripts', () => {
	it('keeps a script under a retired name', () => {
		const existing = Object.fromEntries(RETIRED_SCRIPTS.map((k) => [k, `josh ${k}`]))
		const content = JSON.stringify({ scripts: { ...existing, josh: 'josh' } })

		expect(init_logic.merge_package_scripts(content, {})).toBe(content)
	})
})

describe('get_ai_copy_directories', () => {
	// The skill directories moved to plugin distribution (joshuafolkken/kit#1879), so nothing is copied
	// as a directory any more; the list is kept as the seam for any future distributed directory.
	it('no longer copies the verify-ui skill, which now ships as the kit plugin', () => {
		expect(init_logic.get_ai_copy_directories()).not.toContain('.claude/skills/verify-ui')
	})
})

describe('gitignore template content', () => {
	const GITIGNORE_TEMPLATE_PATH = path.join(PACKAGE_ROOT, 'templates', 'gitignore')
	const GITIGNORE_CONTENT = readFileSync(GITIGNORE_TEMPLATE_PATH, 'utf8')

	it('contains stats-client.html for client bundle analysis', () => {
		expect(GITIGNORE_CONTENT).toContain('stats-client.html')
	})

	it('contains stats-server.html for server bundle analysis', () => {
		expect(GITIGNORE_CONTENT).toContain('stats-server.html')
	})

	it('does not contain bare stats.html', () => {
		expect(GITIGNORE_CONTENT).not.toContain('\nstats.html\n')
	})
})
