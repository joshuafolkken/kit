import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { repo_discovery } from '#scripts/discovery/repo-discovery'
import { init_logic } from '#scripts/init/init-logic'
import { init_logic_workspace } from '#scripts/init/init-logic-workspace'
import { package_path } from '#scripts/init/init-paths'
import { yaml_document } from '#scripts/lib/yaml-document'
import { run_board_theme_addon_testing } from '#scripts/run/board/theme/addon/run-board-theme-addon-testing'
import { run_board_theme_addon_check } from '#scripts/run/board/theme/run-board-theme-addon-check'
import { run_board_theme_addon_host } from '#scripts/run/board/theme/run-board-theme-addon-host'
import { run_board_theme_names } from '#scripts/run/board/theme/run-board-theme-names'
import { project_config } from '#scripts/safe-chain/project-config'
import { DEFAULT_RELEASE_AGE_MINUTES, release_window } from '#scripts/version/release-window'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it, vi } from 'vitest'
import { theme_new } from './theme-new'

// `theme:new` writes a theme repository whose add-on, loaded the way `run:board` loads one, passes the
// suites a theme's own tests run.

const create_directory = temporary_directory('suite')
const NAME = 'sample'
const PACKAGE_NAME = `josh-theme-${NAME}`
const GENERATED = path.join(create_directory('josh-theme-new-'), PACKAGE_NAME)
const SOURCE_DIRECTORY = 'src'
const SOURCE = path.join(GENERATED, SOURCE_DIRECTORY)
const PACKAGE_JSON = 'package.json'
const GITIGNORE = '.gitignore'
const WORKSPACE_YAML = 'pnpm-workspace.yaml'
const DIST = 'dist'
const BUILD = 'pnpm build'
const KIT_PACKAGE = '@joshuafolkken/kit'
const BRIDGE = path.join(GENERATED, 'node_modules', 'bridge.mjs')

theme_new.generate(GENERATED, theme_new.values_for(NAME))
// Imported through a bridge under `node_modules`, which the test runner leaves to Node, so Node itself
// loads the add-on with the host's hooks, as `run:board` does; the runner would otherwise transform
// `index.ts` on its own, past them.
mkdirSync(path.dirname(BRIDGE))
writeFileSync(BRIDGE, "export * from '../src/index.ts'\n")
run_board_theme_addon_host.register()
const generated: unknown = await import(pathToFileURL(BRIDGE).href)
const exported = typeof generated === 'object' && generated !== null ? generated : {}
const result = run_board_theme_addon_check.checked(
	Reflect.get(exported, 'ADDON'),
	NAME,
	run_board_theme_names.KIT_NAMES,
)

function read_json(relative: string): unknown {
	return JSON.parse(readFileSync(path.join(GENERATED, relative), 'utf8'))
}

describe('theme_new.generate', () => {
	it('loads as an add-on the board accepts', () => {
		expect(result).toHaveProperty('addon')
	})

	it('names the package and accepts this kit minor onwards', () => {
		expect(read_json(PACKAGE_JSON)).toMatchObject({
			name: PACKAGE_NAME,
			peerDependencies: { [KIT_PACKAGE]: theme_new.values_for(NAME)['KIT_RANGE'] },
		})
	})

	it('points repository.url at the owner’s repository for trusted publishing', () => {
		const written = path.join(create_directory('josh-theme-owner-'), PACKAGE_NAME)

		theme_new.generate(written, theme_new.values_for(NAME, undefined, 'someone'))

		const manifest: unknown = JSON.parse(readFileSync(path.join(written, PACKAGE_JSON), 'utf8'))

		expect(manifest).toMatchObject({
			repository: { type: 'git', url: `git+https://github.com/someone/${PACKAGE_NAME}.git` },
		})
	})

	it('builds on prepack so the packed tarball holds dist', () => {
		expect(read_json(PACKAGE_JSON)).toMatchObject({
			files: [DIST],
			scripts: { prepack: BUILD },
		})
	})

	it('enables the theme authors’ plugin alone', () => {
		expect(read_json(path.join('.claude', 'settings.json'))).toHaveProperty('enabledPlugins', {
			'josh-theme@kit': true,
		})
	})

	it('dots the ignore file and drops every template suffix', () => {
		expect(existsSync(path.join(GENERATED, GITIGNORE))).toBe(true)
		expect(readFileSync(path.join(SOURCE, 'index.ts'), 'utf8')).not.toContain('{{')
	})
})

// The repository follows kit's conventions, so `josh init` over it adds kit's tooling without a clash:
// kit's base tsconfig, extensionless relative imports, and `theme:build` in place of a build tsconfig.
describe('theme_new.generate — kit conventions', () => {
	it('extends kit’s base tsconfig and emits nothing', () => {
		expect(read_json('tsconfig.json')).toMatchObject({
			extends: './node_modules/@joshuafolkken/kit/tsconfig/base.json',
			compilerOptions: { noEmit: true },
		})
	})

	it('writes no build tsconfig and builds through theme:build', () => {
		expect(existsSync(path.join(GENERATED, 'tsconfig.build.json'))).toBe(false)
		expect(read_json(PACKAGE_JSON)).toMatchObject({
			exports: { '.': './dist/index.js' },
			scripts: { build: 'josh theme:build', dev: 'josh theme:build --watch' },
		})
	})

	// Once `josh init` has run, kit's hooks save copies of edited files, tests among them, under `.josh/tmp/`;
	// agent worktrees under `.claude/worktrees/` carry their own tests and an older kit in node_modules,
	// and left untracked they fail `pnpm publish`'s clean-tree check; their ignore line comes from kit's
	// common template (below).
	it('keeps kit’s scratch files and agent worktrees out of the tests and out of git', () => {
		expect(read_json(PACKAGE_JSON)).toMatchObject({
			scripts: { test: "vitest run --exclude '.josh/**' --exclude '.claude/**'" },
		})
		expect(readFileSync(path.join(GENERATED, GITIGNORE), 'utf8').split('\n')).toContain(
			'.josh/tmp/',
		)
	})

	it.each(['index.ts', 'motion.test.ts', 'boundary.test.ts'])(
		'imports nothing relative with an extension in %s',
		(file) => {
			expect(readFileSync(path.join(SOURCE, file), 'utf8')).not.toMatch(
				/from '\.{1,2}\/[^']*\.ts'/u,
			)
		},
	)
})

// The kit release a theme export publishes is younger than the window `josh init` adds, and the merge
// keeps an existing key whole, so the template carries kit's own `vite` exclusion too.
const AGE_EXCLUSIONS = ['vite', KIT_PACKAGE]

function merged_workspace(): string {
	const written = readFileSync(path.join(GENERATED, WORKSPACE_YAML), 'utf8')
	const template = init_logic_workspace.drop_kit_only_regions(
		readFileSync(package_path(WORKSPACE_YAML), 'utf8'),
	)

	return init_logic_workspace.merge_workspace_yaml(written, template)
}

describe('theme_new.generate — josh init workspace merge', () => {
	it('keeps kit and vite out of the release-age window josh init adds', () => {
		const merged = merged_workspace()

		expect(release_window.parse_release_window(merged)).toStrictEqual({
			minutes: DEFAULT_RELEASE_AGE_MINUTES,
			exclusions: AGE_EXCLUSIONS,
		})
	})

	// Safe Chain reads `.aikido`, not the workspace file, so the mirror `josh init` / `josh sync` write
	// must carry the kit exclusion too, or the kit release is suppressed by its age.
	it('mirrors kit and vite into the .aikido exclusions josh init writes', () => {
		const aikido = project_config.merge_project_config('', merged_workspace())

		expect(yaml_document.parse_yaml(aikido)).toMatchObject({
			'safe-chain': { npm: { minimumPackageAgeExclusions: AGE_EXCLUSIONS } },
		})
	})

	// The export flow installs kit from a pack under `.kit/`, which a checkpoint must never commit; the
	// add-on session's producers leave worktrees under `.claude/worktrees/`, which kit's common template
	// ignores.
	it.each(['.kit/', '.claude/worktrees/'])(
		'keeps %s ignored once josh init merges kit’s .gitignore',
		(line) => {
			const written = readFileSync(path.join(GENERATED, GITIGNORE), 'utf8')
			const merged = init_logic.merge_gitignore(
				written,
				readFileSync(package_path('templates/gitignore'), 'utf8'),
			)

			expect(merged.split('\n')).toContain(line)
		},
	)
})

if ('addon' in result) run_board_theme_addon_testing.motion_suite(result.addon)
run_board_theme_addon_testing.boundary_suite(SOURCE)

describe('theme_new parts', () => {
	it('takes the range from the major and minor', () => {
		expect(theme_new.kit_range('1.3954.0')).toBe('>=1.3954.0')
	})

	it('takes an existing path as an absolute file spec and any other spec as given', () => {
		expect(theme_new.kit_spec(GENERATED)).toBe(`file:${GENERATED}`)
		expect(theme_new.kit_spec('^1.2.0')).toBe('^1.2.0')
	})

	it.each([
		['package.json.template', PACKAGE_JSON],
		['gitignore.template', GITIGNORE],
		[path.join(SOURCE_DIRECTORY, 'index.ts.template'), path.join(SOURCE_DIRECTORY, 'index.ts')],
	])('writes %s as %s', (template, written) => {
		expect(theme_new.output_path(template)).toBe(written)
	})

	it('fills known placeholders and leaves unknown ones', () => {
		expect(theme_new.render('{{NAME}} {{OTHER}}', { NAME: 'x' })).toBe('x {{OTHER}}')
	})

	it('writes beside the main checkout', () => {
		const root = path.join(create_directory('josh-theme-root-'), 'project')

		expect(theme_new.destination_for(NAME, root)).toBe(path.join(path.dirname(root), PACKAGE_NAME))
	})
})

describe('theme_new.main', () => {
	it.each([[[]], [['Bad']], [['a', 'b']]])('refuses %j', (argv) => {
		vi.spyOn(console, 'error').mockReturnValue()

		expect(theme_new.main(argv, GENERATED)).toBe(1)
	})

	it('refuses a directory already there', () => {
		const root = path.join(create_directory('josh-theme-taken-'), 'project')

		mkdirSync(path.join(path.dirname(root), PACKAGE_NAME))
		vi.spyOn(console, 'error').mockReturnValue()

		expect(theme_new.main([NAME], root)).toBe(1)
	})

	it('writes a new repository', () => {
		const root = path.join(create_directory('josh-theme-fresh-'), 'project')

		vi.spyOn(console, 'info').mockReturnValue()

		const written = path.join(path.dirname(root), PACKAGE_NAME, PACKAGE_JSON)

		expect(theme_new.main([NAME, '--kit', '^1.0.0'], root)).toBe(0)
		expect(readFileSync(written, 'utf8')).toContain('"@joshuafolkken/kit": "^1.0.0"')
	})
})

describe('theme_new.main repository owner', () => {
	it('writes the origin’s owner into repository.url', () => {
		const root = path.join(create_directory('josh-theme-origin-'), 'project')

		vi.spyOn(console, 'info').mockReturnValue()
		vi.spyOn(repo_discovery, 'resolve_current_owner').mockReturnValue('someone')
		theme_new.main([NAME], root)

		const written = path.join(path.dirname(root), PACKAGE_NAME, PACKAGE_JSON)

		expect(readFileSync(written, 'utf8')).toContain(`github.com/someone/${PACKAGE_NAME}.git`)
	})

	it('warns when no origin gives an owner', () => {
		const root = path.join(create_directory('josh-theme-bare-'), 'project')
		const warn = vi.spyOn(console, 'warn').mockReturnValue()

		vi.spyOn(console, 'info').mockReturnValue()
		vi.spyOn(repo_discovery, 'resolve_current_owner').mockReturnValue(undefined)
		theme_new.main([NAME], root)

		expect(warn).toHaveBeenCalledWith(expect.stringContaining('repository.url'))
	})
})

describe('theme_new.main closing hint', () => {
	it('closes with the commands that take the repository to the board', () => {
		const root = path.join(create_directory('josh-theme-next-'), 'project')
		const info = vi.spyOn(console, 'info').mockReturnValue()
		const destination = path.join(path.dirname(root), PACKAGE_NAME)

		theme_new.main([NAME, '--kit', '^1.0.0'], root)

		expect(info).toHaveBeenCalledWith(
			expect.stringContaining(`  cd ${destination} && pnpm install && pnpm josh start --yes`),
		)
	})
})

describe('theme_new.next_steps', () => {
	it('is the line the authoring guide lists', () => {
		const guide = readFileSync(package_path(path.join('docs', 'board-theme-authoring.md')), 'utf8')

		expect(guide).toContain(
			`\`\`\`sh\n${theme_new.next_steps('../josh-theme-<name>').join('\n')}\n\`\`\``,
		)
	})

	it('creates the GitHub repository, which josh start --yes plans only with --github', () => {
		expect(theme_new.next_steps('x').join('\n')).toContain('--github --public')
	})
})

describe('theme_new.main --scope', () => {
	it('names the package under the scope, the repository unscoped', () => {
		const parent = create_directory('josh-theme-scope-')
		const written = path.join(parent, PACKAGE_NAME, PACKAGE_JSON)

		vi.spyOn(console, 'info').mockReturnValue()
		theme_new.main([NAME, '--scope', '@someone', '--kit', '^1.0.0'], path.join(parent, 'project'))

		const manifest: unknown = JSON.parse(readFileSync(written, 'utf8'))

		expect(manifest).toMatchObject({ name: theme_new.package_name(NAME, '@someone') })
		expect(theme_new.package_name(NAME, '@someone')).toBe(`@someone/${PACKAGE_NAME}`)
	})

	it.each([['someone'], ['@Bad']])('refuses the scope %s', (scope) => {
		vi.spyOn(console, 'error').mockReturnValue()

		expect(theme_new.main([NAME, '--scope', scope], GENERATED)).toBe(1)
	})
})

describe('theme_new.main --kit <tarball>', () => {
	it('copies the tarball into .kit/ and installs it by a relative spec', () => {
		const pack = 'kit-sample.tgz'
		const parent = create_directory('josh-theme-pack-')
		const tarball = path.join(parent, pack)
		const destination = path.join(parent, PACKAGE_NAME)

		writeFileSync(tarball, 'pack')
		vi.spyOn(console, 'info').mockReturnValue()
		theme_new.main([NAME, '--kit', tarball], path.join(parent, 'project'))

		expect(readFileSync(path.join(destination, '.kit', pack), 'utf8')).toBe('pack')
		expect(readFileSync(path.join(destination, PACKAGE_JSON), 'utf8')).toContain(
			`"${KIT_PACKAGE}": "file:./.kit/${pack}"`,
		)
	})
})
