import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type ts from '@typescript/typescript6'
import { gh_subcommand_guard, type GhSpawn } from '#tools/gh/gh-subcommand-guard'
import { beforeAll, describe, expect, it, vi } from 'vitest'

// joshuafolkken/kit#1063: the mechanical check joshuafolkken/kit#1022's survey did not have. That
// survey counted `exec_gh_command` call sites, so a direct `execa` / `execaSync` spawn of `gh` was
// never counted and `scripts-ai/issue-prep.ts` was missed entirely. These tests fix two things: that
// the repository holds no un-allowlisted spawn, and that the scanner really does see every shape one
// can be written in — a scan that quietly matched nothing would report success exactly as the
// survey did.
//
// The fixtures below are source text handed to the parser, not code in this file, so writing a
// forbidden spawn out in full here is not itself one.

// Which files reach the parser. `typescript` exports a non-configurable property, so it cannot be
// spied on in place and the module is replaced by a copy whose parser records its calls.
const parse = vi.hoisted(() => vi.fn<(file: string) => void>())

vi.mock('@typescript/typescript6', async (import_original) => {
	const { default: actual } = await import_original<{ default: typeof ts }>()

	function createSourceFile(...args: Parameters<typeof actual.createSourceFile>): ts.SourceFile {
		parse(args[0])

		return actual.createSourceFile(...args)
	}

	return { default: { ...actual, createSourceFile } }
})

const FIXTURE_FILE = 'tools/fixture.ts'
const NESTED_FIXTURE_FILE = 'tools/git/fixture.ts'
// The real module on disk that the import-resolution cases name, in the three spellings a
// `tools/` file can reach it by.
const RELATIVE_MODULE = './gh/gh-subcommand-guard-fixture'
const SUBPATH_MODULE = '#tools/gh/gh-subcommand-guard-fixture'
const PARENT_MODULE = '../gh/gh-subcommand-guard-fixture'
const GH_CONSTANT = 'FIXTURE_GH_BINARY'
const GIT_CONSTANT = 'FIXTURE_GIT_BINARY'
// A real distributed module that declares the `gh` binary name, for the `#scripts/*` spelling the
// guard's main target — `scripts/` itself — reaches it by.
const SCRIPTS_SUBPATH_MODULE = '#scripts/rules/gh-argv'
const SCRIPTS_GH_CONSTANT = 'GH_COMMAND'
const SCRIPTS_DIRECTORY = 'scripts'
const EPIC_MODULE_FILE = 'scripts/epic/epic.ts'
const GH_EXEC_FILE = 'scripts/gh/git-gh-exec.ts'
const START_EXEC_FILE = 'scripts/init/start-exec.ts'
// What a REST request's spawn reports as: `api` written inline, or an argument list built
// elsewhere.
const REST_SUBCOMMANDS: ReadonlySet<string> = new Set([
	gh_subcommand_guard.API_SUBCOMMAND,
	gh_subcommand_guard.DYNAMIC_SUBCOMMAND,
])
const TOOLS_DIRECTORY = 'tools'
const REPO_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PACKAGE_JSON = path.join(REPO_ROOT, 'package.json')
// A repository scan parses every file under scripts/: about six seconds alone, past
// the ten-second suite default once the gate runs its checks side by side. The allowance is
// wall-clock only; the assertions are unchanged.
const SCAN_TIMEOUT_MS = 60_000

// The scan only reads, so the suites that inspect the repository share one pass instead of parsing
// every file under scripts/ once each (joshuafolkken/kit#3083).
const repository: { spawns: ReadonlyArray<GhSpawn> } = { spawns: [] }

beforeAll(() => {
	repository.spawns = gh_subcommand_guard.scan_repository()
}, SCAN_TIMEOUT_MS)

function scan(source: string): Array<GhSpawn> {
	return gh_subcommand_guard.find_gh_spawns(source, FIXTURE_FILE)
}

function subcommands(source: string, file: string = FIXTURE_FILE): Array<string> {
	return gh_subcommand_guard.find_gh_spawns(source, file).map((spawn) => spawn.subcommand)
}

// `import { <name> } from '<module>'`, followed by a spawn of whatever it bound.
function importing(module: string, name: string, local: string = name): string {
	const clause = local === name ? name : `${name} as ${local}`

	return [`import { ${clause} } from '${module}'`, `await execa(${local}, ['issue', 'view'])`].join(
		'\n',
	)
}

describe('gh subcommand guard — the repository as it stands', () => {
	it(
		'spawns gh only through `gh api`, apart from the allowlisted calls',
		() => {
			const violations = repository.spawns.filter((spawn) => !gh_subcommand_guard.is_allowed(spawn))

			expect(
				violations.map((spawn) => gh_subcommand_guard.describe_violation(spawn)),
			).toStrictEqual([])
		},
		SCAN_TIMEOUT_MS,
	)
})

describe('gh subcommand guard — the shared REST layer', () => {
	// joshuafolkken/kit#2901: a REST request is spawned by the shared layer and nowhere else, so the
	// request budget, the failure text, the proxy bypass and the unit suite's network block apply to
	// every one of them rather than to whichever reader remembered to spell each out.
	it(
		'spawns `gh api` only inside the shared REST layer',
		() => {
			const outside = repository.spawns.filter(
				(spawn) => REST_SUBCOMMANDS.has(spawn.subcommand) && spawn.file !== GH_EXEC_FILE,
			)

			expect(outside.map((spawn) => gh_subcommand_guard.describe_violation(spawn))).toStrictEqual(
				[],
			)
		},
		SCAN_TIMEOUT_MS,
	)
})

describe('gh subcommand guard — what the scan reaches', () => {
	// The blind spot itself. `scripts-ai/` was outside joshuafolkken/kit#1042's grep, so a scan that
	// covered only `scripts/` would pass while `josh issue <N>` still spawned `gh issue view`. Those
	// entry points now live under `scripts/` (joshuafolkken/kit#2903), so the one tree reaches them.
	it('reads every file under scripts/, the former scripts-ai/ entry points included', () => {
		expect(gh_subcommand_guard.SCANNED_DIRECTORIES).toStrictEqual([
			SCRIPTS_DIRECTORY,
			TOOLS_DIRECTORY,
		])
		expect(gh_subcommand_guard.source_files(SCRIPTS_DIRECTORY)).toContain(EPIC_MODULE_FILE)
		expect(gh_subcommand_guard.source_files(SCRIPTS_DIRECTORY)).toContain(GH_EXEC_FILE)
	})

	// A scan that matched nothing would satisfy the assertion above without checking anything.
	it(
		'finds the gh spawns that do exist',
		() => {
			const found = repository.spawns

			expect(found.length).toBeGreaterThan(0)
			expect(found.map((spawn) => spawn.file)).toContain(GH_EXEC_FILE)
		},
		SCAN_TIMEOUT_MS,
	)

	// joshuafolkken/kit#3262: `josh start` once spawned gh through a `command` parameter, which the
	// scan cannot resolve, so its `gh repo create` passed unseen.
	it(
		"sees josh start's gh spawns by their subcommand",
		() => {
			const start = repository.spawns.filter((spawn) => spawn.file === START_EXEC_FILE)

			expect(start.map((spawn) => spawn.subcommand)).toStrictEqual(['--version', 'auth', 'repo'])
		},
		SCAN_TIMEOUT_MS,
	)
})

describe('gh subcommand guard — the allowlist', () => {
	// A stale exemption is a hole nobody can see. Every entry must name a spawn that is really
	// there, and say why it cannot be a REST call.
	it(
		'keeps no entry that matches nothing',
		() => {
			const found = repository.spawns
			const unmatched = gh_subcommand_guard.ALLOWED_SPAWNS.filter((entry) =>
				found.every((spawn) => spawn.file !== entry.file || spawn.subcommand !== entry.subcommand),
			)

			expect(unmatched).toStrictEqual([])
		},
		SCAN_TIMEOUT_MS,
	)

	it('gives every entry a reason', () => {
		for (const entry of gh_subcommand_guard.ALLOWED_SPAWNS) {
			expect(entry.reason.length).toBeGreaterThan(0)
		}
	})
})

describe('gh subcommand guard — the shapes a spawn is written in', () => {
	it('catches a one-line synchronous spawn', () => {
		expect(subcommands(`const r = execaSync('gh', ['issue', 'view', '42'])`)).toStrictEqual([
			'issue',
		])
	})

	it('catches an asynchronous spawn', () => {
		expect(subcommands(`await execa('gh', ['pr', 'merge'])`)).toStrictEqual(['pr'])
	})

	// The shape `propagate-steps.ts` hid from a naive grep: `'gh'` sits on its own line, so a pattern
	// anchored on `execaSync('gh'` as one string matches nothing.
	it('catches a multi-line spawn with the binary on its own line', () => {
		const source = [
			'const result = execaSync(',
			"\t'gh',",
			"\t['label', 'create', name],",
			'\t{ reject: false },',
			')',
		].join('\n')

		expect(subcommands(source)).toStrictEqual(['label'])
	})
})

describe('gh subcommand guard — spellings other than execa', () => {
	it('catches a node built-in spawn, plain and through a namespace', () => {
		expect(subcommands(`spawnSync('gh', ['repo', 'view'])`)).toStrictEqual(['repo'])
		expect(subcommands(`child_process.execFileSync('gh', ['issue', 'close'])`)).toStrictEqual([
			'issue',
		])
	})

	it('catches a whole command string', () => {
		expect(subcommands(`execSync('gh issue view 42 --json title')`)).toStrictEqual(['issue'])
	})

	it("catches execa's script tag, configured or not", () => {
		expect(subcommands('await $`gh pr merge 42`')).toStrictEqual(['pr'])
		expect(subcommands('await $({ reject: false })`gh issue close 42`')).toStrictEqual(['issue'])
	})
})

describe('gh subcommand guard — a spawn function under another name', () => {
	// The shape that hid a live `gh repo view` in `scripts-ai/telegram-test.ts` from
	// joshuafolkken/kit#1022's survey and from this guard's own first draft: the callee is neither
	// `execa` nor a node built-in, it is a local name bound to one.
	it('catches a spawn through a promisified or aliased spawn function', () => {
		const promisified = [
			`const exec_file_async = promisify(execFile)`,
			`await exec_file_async('gh', ['repo', 'view', '--json', 'nameWithOwner'])`,
		].join('\n')
		const aliased = [`const run = execaSync`, `run('gh', ['issue', 'view'])`].join('\n')

		expect(subcommands(promisified)).toStrictEqual(['repo'])
		expect(subcommands(aliased)).toStrictEqual(['issue'])
	})

	// `execa('gh', to_gh_api_args(request))` — the arguments are built elsewhere, so no first
	// argument can be read. Reported rather than skipped: "could not tell" is what let the original
	// survey pass.
	it('reports an argument list it cannot read as dynamic', () => {
		expect(subcommands(`execaSync('gh', build_args(request), options)`)).toStrictEqual([
			gh_subcommand_guard.DYNAMIC_SUBCOMMAND,
		])
		expect(subcommands(`execaSync('gh', [...prefix, 'issue'])`)).toStrictEqual([
			gh_subcommand_guard.DYNAMIC_SUBCOMMAND,
		])
	})

	it('accepts a REST call', () => {
		const source = `execaSync('gh', ['api', 'repos/o/r', '--jq', '.full_name'])`

		expect(subcommands(source)).toStrictEqual([gh_subcommand_guard.API_SUBCOMMAND])
		expect(scan(source).every((spawn) => gh_subcommand_guard.is_allowed(spawn))).toBe(true)
	})

	it('ignores a spawn of another binary', () => {
		expect(subcommands(`execaSync('git', ['status', '--short'])`)).toStrictEqual([])
	})

	// The scan keys on the spawn, never on `exec_gh_command` — counting that helper's call sites is
	// exactly the mistake being guarded against.
	it('finds a direct spawn in a file that never mentions the shared helper', () => {
		const source = `import { execa } from 'execa'\nawait execa('gh', ['issue', 'close'])`

		expect(source).not.toContain('exec_gh_command')
		expect(subcommands(source)).toStrictEqual(['issue'])
	})
})

describe('gh subcommand guard — a binary named indirectly', () => {
	// The documented limit, pinned so it stays a decision rather than becoming an oversight: a
	// binary the file cannot resolve is skipped, because reporting every one of them would need an
	// allowlist entry for each spawn here that launches pnpm, git, sh or tsx.
	it('skips a binary it cannot resolve, and still reports an unreadable argument list', () => {
		expect(subcommands(`execa(resolve_bin(), ['issue', 'edit'])`)).toStrictEqual([])
		expect(subcommands(`execa('gh', build_args())`)).toStrictEqual([
			gh_subcommand_guard.DYNAMIC_SUBCOMMAND,
		])
	})

	it('resolves a name held in a const declared after the call', () => {
		const source = [`await execa(GH, ['repo', 'view'])`, `const GH = 'gh'`].join('\n')

		expect(subcommands(source)).toStrictEqual(['repo'])
	})

	it('resolves a name held in a let, and one written as a template literal', () => {
		expect(
			subcommands([`let bin = 'gh'`, `execaSync(bin, ['issue', 'edit'])`].join('\n')),
		).toStrictEqual(['issue'])
		expect(subcommands('execaSync(`gh`, [`label`, `list`])')).toStrictEqual(['label'])
	})
})

// joshuafolkken/kit#1073. The same evasion as a same-file `const GH = 'gh'`, one file further out:
// the guard now reads the imported module and takes its own string constant.
describe('gh subcommand guard — a binary named through an import', () => {
	it('resolves a name imported from a relative module', () => {
		expect(subcommands(importing(RELATIVE_MODULE, GH_CONSTANT))).toStrictEqual(['issue'])
	})

	it('resolves a name imported under an alias', () => {
		expect(subcommands(importing(RELATIVE_MODULE, GH_CONSTANT, 'bin'))).toStrictEqual(['issue'])
	})

	// The two spellings a cross-directory import takes: the `#tools/*` subpath `package.json`
	// declares, and the parent-relative `../…` form read from the importing file's own directory.
	it('resolves the subpath and parent-relative spellings of the same module', () => {
		expect(subcommands(importing(SUBPATH_MODULE, GH_CONSTANT))).toStrictEqual(['issue'])
		expect(
			subcommands(importing(SCRIPTS_SUBPATH_MODULE, SCRIPTS_GH_CONSTANT), 'scripts/fixture.ts'),
		).toStrictEqual(['issue'])
		expect(subcommands(importing(PARENT_MODULE, GH_CONSTANT), NESTED_FIXTURE_FILE)).toStrictEqual([
			'issue',
		])
	})

	// `moduleResolution: bundler` plus `"type": "module"` make `./x.js` name `x.ts`, so a specifier
	// written with its extension has to be followed too — looked for at `x.js.ts` it would find
	// nothing and skip the spawn, which is the evasion this whole block exists to close.
	it('resolves a specifier written with an extension', () => {
		expect(subcommands(importing(`${RELATIVE_MODULE}.js`, GH_CONSTANT))).toStrictEqual(['issue'])
		expect(subcommands(importing(`${RELATIVE_MODULE}.ts`, GH_CONSTANT))).toStrictEqual(['issue'])
	})

	// Resolving the name is not by itself a report: only a name that resolves to `gh` is one.
	it('reports nothing for an imported name that is another binary', () => {
		expect(subcommands(importing(RELATIVE_MODULE, GIT_CONSTANT))).toStrictEqual([])
	})

	// The hop is a single one, and an unresolvable specifier stays skipped rather than guessed at.
	it('skips an import it cannot follow', () => {
		expect(subcommands(importing('./no-such-module', GH_CONSTANT))).toStrictEqual([])
		expect(subcommands(importing('execa', GH_CONSTANT))).toStrictEqual([])
		expect(subcommands(importing(RELATIVE_MODULE, 'NOT_DECLARED_THERE'))).toStrictEqual([])
	})
})

// The first draft of this scanner blanked comments with a regex, which decided for itself what was
// code and what was not — and got it wrong in both directions. Parsing removes the question, and
// these hold that answer in place.
describe('gh subcommand guard — prose and strings are not spawns', () => {
	it('ignores a command quoted in a line comment', () => {
		expect(subcommands(`// it used to call execaSync('gh', ['issue', 'view'])`)).toStrictEqual([])
	})

	it('ignores a command quoted in a block comment', () => {
		expect(subcommands(`/* was execaSync('gh', ['label', 'create']) */`)).toStrictEqual([])
	})

	// A `/*` inside a string literal is not a comment. Reading it as one blanked everything to the
	// next `*/` — measured at hundreds of lines across 27 files, every spawn in them invisible.
	it('does not let a comment opener inside a string blind the rest of the file', () => {
		const source = [`const glob = 'src/*'`, `execaSync('gh', ['issue', 'view'])`].join('\n')

		expect(scan(source)).toStrictEqual([{ file: FIXTURE_FILE, line: 2, subcommand: 'issue' }])
	})

	it('does not let a double slash inside a string hide a spawn beside it', () => {
		const source = `const note = 'a // b'; execaSync('gh', ['pr', 'view'])`

		expect(subcommands(source)).toStrictEqual(['pr'])
	})

	it('does not lose a spawn to quotes inside a regular expression literal', () => {
		const source = [`const quoted = /['"]/u`, `execaSync('gh', ['issue', 'comment'])`].join('\n')

		expect(subcommands(source)).toStrictEqual(['issue'])
	})
})

describe('gh subcommand guard — line numbers and URLs', () => {
	it('does not read a URL as the start of a comment', () => {
		const source = [
			`const url = 'https://example.test/x'`,
			`execaSync('gh', ['issue', 'view'])`,
		].join('\n')

		expect(subcommands(source)).toStrictEqual(['issue'])
	})

	it('reports the line the spawn is written on', () => {
		const source = [
			'// one',
			`// two: execaSync('gh', ['pr', 'create'])`,
			'',
			`execaSync('gh', ['issue', 'edit'])`,
		].join('\n')

		expect(scan(source)).toStrictEqual([{ file: FIXTURE_FILE, line: 4, subcommand: 'issue' }])
	})
})

// joshuafolkken/kit#10097: a file that cannot spawn is not parsed, and the text test that decides it
// must pass every spelling the parser would have caught.
describe('gh subcommand guard — which files are parsed', () => {
	it('does not parse a source that cannot spawn', () => {
		parse.mockClear()

		expect(subcommands('const note = `gh issue ${String(1)}`')).toStrictEqual([])
		expect(parse).not.toHaveBeenCalled()
	})

	it('parses a source that may spawn', () => {
		parse.mockClear()
		subcommands(`execa('gh', ['api'])`)

		expect(parse).toHaveBeenCalledWith(FIXTURE_FILE)
	})

	it.each([
		'await $ `gh pr merge`',
		'await $ ({ reject: false })`gh pr merge`',
		'await $<string>`gh pr merge`',
		'await $\n`gh pr merge`',
		'await $/* tag */`gh pr merge`',
	])('still catches the script tag written as %j', (source) => {
		expect(subcommands(source)).toStrictEqual(['pr'])
	})

	it('still catches a spawn function spelled with a unicode escape', () => {
		expect(subcommands(String.raw`\u0065xecSync('gh issue view 42')`)).toStrictEqual(['issue'])
	})
})

describe('gh subcommand guard — the failure message', () => {
	it('names the file, the line and the command', () => {
		const message = gh_subcommand_guard.describe_violation({
			file: EPIC_MODULE_FILE,
			line: 21,
			subcommand: 'issue',
		})

		expect(message).toContain(`${EPIC_MODULE_FILE}:21`)
		expect(message).toContain('gh issue')
	})

	it('says what to do about it', () => {
		expect(gh_subcommand_guard.GUIDANCE).toContain('exec_gh_api')
		expect(gh_subcommand_guard.GUIDANCE).toContain('ALLOWED_SPAWNS')
	})
})

// This module imports `typescript`, which is a devDependency, and it is used by nothing but the
// test above. Shipping it would put an undeclared dependency on the published surface.
describe('gh subcommand guard — what is published', () => {
	it('lives in tools/, which the package files do not name', () => {
		const manifest: unknown = JSON.parse(readFileSync(PACKAGE_JSON, 'utf8'))
		const { files } = manifest as { files: ReadonlyArray<string> }

		expect(path.relative(REPO_ROOT, fileURLToPath(import.meta.url))).toMatch(/^tools\//u)
		expect(files).not.toContain(TOOLS_DIRECTORY)
	})
})
