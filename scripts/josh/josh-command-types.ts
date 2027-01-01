import { ENV_FILE_NAME } from '#ports'

// The file, loaded only when it is there. The filename comes from the module that reads the same
// file from inside `playwright.config.ts`, so the two readers of `.env` cannot end up pointed at two
// different files (#820).
//
// **There is no mandatory counterpart any more.** `--env-file=.env` aborts before the script's first
// line when the file is missing, which is wrong for every command kit ships: `doctor` runs from
// anywhere, including a directory with no project at all, and `notify` /
// `followup` run in cloud sessions that carry their credentials as environment variables and keep no
// `.env` at all. A command that needs a value to be present says so itself,
// where it can name what is missing.
const OPTIONAL_ENV_FILE_FLAGS: ReadonlyArray<string> = [`--env-file-if-exists=${ENV_FILE_NAME}`]

type CommandCategory =
	'Development' | 'Project' | 'Workflow' | 'Versioning' | 'Maintenance' | 'Git hooks' | 'AI tools'

// The two vocabularies are runtime tuples the types are derived from, rather than bare unions. A
// union exists only at compile time, so the completeness test and the generated reference
//  would each have to restate the values to check or render them — two
// copies that drift apart silently. Deriving the type from the tuple keeps one definition.
const COMMAND_AUDIENCES = ['developer', 'maintainer', 'automation'] as const
// Declare every real side effect of a command (git, network, release, processes…), not just
// `files`: `review:selfcheck` runs the commands declared `none` / `files` in a scratch tree, so an
// under-declared one runs there for real. `theme:launch` was declared `['files']` though it pushes
// and publishes; `sync` likewise though it creates GitHub labels. `check-records`: the command reads the
// lane's check records and refuses a tree the scoped checks have not read — a scratch tree never has
// them, so `review:brief` exits 1 there by design.
const COMMAND_SIDE_EFFECTS = [
	'none',
	'files',
	'git',
	'network',
	'processes',
	'notifications',
	'release',
	'check-records',
] as const

type CommandAudience = (typeof COMMAND_AUDIENCES)[number]
type CommandSideEffect = (typeof COMMAND_SIDE_EFFECTS)[number]
// The synopsis is a claim about the command's own parser, not a summary of its description, and
// `josh-command-reference.test.ts` checks it against that parser. Three rules keep it honest: an
// empty string means the command takes no arguments at all — never "it takes some we did not list";
// a flag that only reformats output, `--json` among them, is named like any other; and a positional
// appears only where the script actually reads one.
type CommandReference = readonly [
	arguments_synopsis: string,
	audience: CommandAudience,
	side_effects: ReadonlyArray<CommandSideEffect>,
]

// One `pnpm josh <command> <arguments>` line of a usage block, with the comment printed after it.
interface CommandExample {
	arguments: string
	note?: string
}

// Spellings of one option — `-y` and `--yes` — rendered side by side.
interface CommandFlag {
	names: ReadonlyArray<string>
	description: string
}

// What `josh help <command>` prints and what the reference pages render between their usage
// markers — one source for both, so the page and the terminal cannot disagree (#3932). Each command's
// entry carries its own, so a command cannot be registered without one (#4185).
interface CommandUsage {
	examples: ReadonlyArray<CommandExample>
	flags?: ReadonlyArray<CommandFlag>
}

// A weight or memory figure read when the command starts, from its arguments.
type DeclaredLoad = (command_arguments: ReadonlyArray<string>) => number

interface CommandEntry {
	script?: string
	shell?: ReadonlyArray<string>
	description: string
	category: CommandCategory
	reference: CommandReference
	usage: CommandUsage
	tsx_arguments?: ReadonlyArray<string>
	default_script_arguments?: ReadonlyArray<string>
	// Composite (`sh -c`) commands reject extra CLI arguments instead of swallowing them; this
	// names the sub-commands that do accept them, so the refusal points somewhere useful.
	argument_targets?: ReadonlyArray<string>
	// Flags that turn the invocation into a read whatever its declared side effects — `ship --log` —
	// so a scope that may not implement passes it (`josh-read-only.ts`). Declared here, not read off
	// `side_effects`: `none` there is documentation, not a write audit (`edit:files` writes).
	read_only_flags?: ReadonlyArray<string>
	// A command whose every invocation only reads — `cost:audit`, `read:set` — so it passes the same
	// scope with no flag (`josh-read-only.ts`). Declared only after its code paths are audited for writes.
	is_read_only?: boolean
	// Flags that keep a declared read from passing when it writes, including --flag=value spellings.
	write_flags?: ReadonlyArray<string>
	// A command that only makes sense inside the kit repository itself — the rule-compliance eval and
	// the run measurements that analyze kit's own development. It is dropped from a consumer's
	// `josh --help` and refused with guidance when run in a consumer project, so a distributed help
	// listing carries only what a consumer can run. The audience in
	// `reference` separately decides whether the command appears in the default listing.
	is_kit_only?: boolean
	// The cores the command reserves from the machine-wide budget before it starts its heavy tools.
	// `josh-logic.ts` claims them at the one dispatch point every command
	// passes through, so the command only declares the number. A function means the weight is read
	// when the command starts: the unit suite's share depends on what else is running at that moment.
	// **The edit hook declares none, on purpose.** It formats one file per edit and finishes in well
	// under a second, so a wait for room on the machine would stall every edit for the length of
	// another lane's check. The function is handed the command's arguments, so a run over a subset
	// claims for the subset (`lint:rule --paths`, joshuafolkken/kit#9854).
	core_weight?: number | DeclaredLoad
	// The memory the command's tools hold, claimed with its cores; read like
	// `core_weight`, and none declared is none waited for.
	memory_mb?: number | DeclaredLoad
	// A unit suite's claim, whose weight is its worker count (`gate_plan.DIRECT_UNIT_CLAIM`).
	is_unit_claim?: boolean
	// A standalone check a lane child runs detached and waits for one prompt-cache chunk
	// (`bounded-check.ts`, joshuafolkken/kit#8708).
	is_bounded?: boolean
}

// The name `josh gate` registers under. It lives here rather than in `verification-gate.ts` so a
// consumer of the name — the command map, `propagate` — does not import the script module: that
// module carries a `process.argv[1] === import.meta.url` main guard, and esbuild bundles every
// import into one `dist/josh.js` where that guard matches on *any* `josh` invocation.
const GATE_COMMAND = 'gate'

// The type check, the spell check, prettier and — where the project lints with it — eslint keep a
// content-addressed cache, so a second run reads only what changed. Oxlint keeps none.
//
// Neither the type check nor the spell check needs an invalidation rule of its own. `tsc` records
// the compiler options inside the build-info file and re-checks everything when they differ, and
// `cspell` records a content hash of every config and dictionary file it loaded as that entry's dependency — so editing
// `tsconfig.json` or `cspell.config.yaml` invalidates what it should. Kit's CI
// restores the two and prettier's (`.github/workflows/ci.yml` → `static-checks`); the distributed
// workflow restores the spell check's and eslint's (`templates/workflows/ci.yml`).
//
// **eslint's does need one, and it is not here**. ESLint hashes the
// *serialized* config, which drops every rule's `create`, so editing `eslint/rules/*.js` would leave
// every cached entry valid on every cache file below. The answer is a content fingerprint of the rule modules
// carried in the shared config's `settings` — `eslint/config-fingerprint.js` — because one value
// there invalidates the gate's cache, the scoped one and the edit hook's at once, while a rule
// written per cache file would have to be repeated for each and would go stale one file at a time.
//
// Every location is passed explicitly rather than left to the tool's default, eslint's included:
// the ignore rules have to name the same paths, and a constant that merely copies a default is
// wrong the moment the default moves without anything failing. `IGNORED_CACHE_FILES` below is what
// the ignore rules are asserted against — `.gitignore` (which `useGitignore` also makes the spell
// check's exclusion) and the distributed `cspell/index.yaml`, which does not wait for a
// `josh sync` to reach a consumer.
const ESLINT_CACHE_FILE = '.eslintcache'
const TS_BUILD_INFO_FILE = '.tsbuildinfo'
const CSPELL_CACHE_FILE = '.cspellcache'
const ESLINT_EDIT_CACHE_FILE = '.eslintcache.edit'
const ESLINT_RELATED_CACHE_FILE = '.eslintcache.related'
// The scoped fix pass runs typed beside the untyped scoped lint, and each rewrites its file whole.
const ESLINT_RELATED_FIX_CACHE_FILE = '.eslintcache.related-fix'
const PRETTIER_CACHE_FILE = '.prettiercache'
const PRETTIER_RELATED_CACHE_FILE = '.prettiercache.related'
// The pre-commit hook's own, because a staged-files run on the gate's file degrades it: cspell prunes
// every entry the run did not visit, and `eslint --quiet` stores a
// report without its warnings under the same config hash the gate reads.
const CSPELL_COMMIT_CACHE_FILE = '.cspellcache.commit'
const ESLINT_COMMIT_CACHE_FILE = '.eslintcache.commit'

type GateCachePortability = 'raw' | 'rooted-json'

interface GateCacheSpec {
	cache_file: string
	portability: GateCachePortability
}

const ROOTED_JSON_PORTABILITY: GateCachePortability = 'rooted-json'

// One declaration controls both the one-time lane seed and the caches a gate keeps current across
// worktrees (#2060). ESLint stores absolute file paths and must be rebased; cspell stores relative
// keys and can move byte-for-byte. TypeScript's build info is still seeded once, but is not
// continuously published until its dependency-path portability is established on every project.
const ESLINT_CACHE_SPEC: GateCacheSpec = {
	cache_file: ESLINT_CACHE_FILE,
	portability: ROOTED_JSON_PORTABILITY,
}
const TS_CACHE_SPEC: GateCacheSpec = {
	cache_file: TS_BUILD_INFO_FILE,
	portability: 'raw',
}
const CSPELL_CACHE_SPEC: GateCacheSpec = {
	cache_file: CSPELL_CACHE_FILE,
	portability: 'raw',
}
const ESLINT_RELATED_CACHE_SPEC: GateCacheSpec = {
	cache_file: ESLINT_RELATED_CACHE_FILE,
	portability: ROOTED_JSON_PORTABILITY,
}
const ESLINT_RELATED_FIX_CACHE_SPEC: GateCacheSpec = {
	cache_file: ESLINT_RELATED_FIX_CACHE_FILE,
	portability: ROOTED_JSON_PORTABILITY,
}
// The gate's untyped eslint pass (joshuafolkken/kit#10040): the untyped config changes every entry's
// config hash, so it keeps a file of its own, seeded into a lane and cached in CI as the typed one is.
const ESLINT_UNTYPED_CACHE_FILE = '.eslintcache.untyped'
const ESLINT_UNTYPED_CACHE_SPEC: GateCacheSpec = {
	cache_file: ESLINT_UNTYPED_CACHE_FILE,
	portability: ROOTED_JSON_PORTABILITY,
}
// **Prettier's caches are in neither list: they do not survive a move to another checkout.**
// Prettier 3 hashes each file's resolved options, *its absolute `filepath` included*, into the entry,
// so rebasing the keys as ESLint's are still leaves every entry a miss — two checkouts of one tree
// were measured sharing none of their 3,526 option hashes. Each checkout keeps a warm cache of its own.
const GATE_CACHE_SPECS: ReadonlyArray<GateCacheSpec> = [
	ESLINT_CACHE_SPEC,
	TS_CACHE_SPEC,
	CSPELL_CACHE_SPEC,
	ESLINT_UNTYPED_CACHE_SPEC,
]
const SHARED_CACHE_SPECS: ReadonlyArray<GateCacheSpec> = [
	ESLINT_CACHE_SPEC,
	ESLINT_RELATED_CACHE_SPEC,
	ESLINT_RELATED_FIX_CACHE_SPEC,
	CSPELL_CACHE_SPEC,
]
const GATE_CACHE_FILES: ReadonlyArray<string> = GATE_CACHE_SPECS.map((spec) => spec.cache_file)

// The `PostToolUse` edit hook runs eslint too, and ESLint *deletes* the file at `--cache-location`
// whenever it is started without `--cache` — so a shared file would be wiped by every single edit,
// leaving the gate a cold lint. The hook is given a location of its own rather than the
// gate's because the two run at the same time: `josh gate` lints beside the review
// while this hook fires on every edit, and each eslint run rewrites its cache file whole from the
// copy it loaded at start-up — so two writers silently discard each other's entries. A file of its
// own makes the hook structurally unable to degrade the cache this exists to protect.
//
// **Pruning is not the reason**, though it reads like one: `file-entry-cache` defaults `noPrune` to
// true, and a single-file run against the gate's full cache was measured byte-identical, so a shared
// file would keep the entries that run never visited.
// The same reasoning for the scoped lint. `josh lint:related` is what an implementation loop calls
// between edits, and `josh gate` lints beside the review — so those two run at the
// same time as readily as the hook and the gate do. Whichever of a pair sharing one file wrote last
// would replace it with "the copy I loaded at start-up plus what I visited", so a narrowed run
// finishing during a whole-tree run would roll the cache back to its pre-gate state, and a
// whole-tree run finishing second would discard the narrowed one's entries.
//
// **The warming this gives up is worth less than the entries it stops losing.** A shared file would
// let a narrowed run warm the gate's cache only while the two never overlap; a file of its own is
// warm from its own second call onwards, and the gate's stays exactly as the gate left it.
//
// **The lint's target scope is untouched.** This is where a cache is written, not what is read:
// `josh lint:related` and the gate's `josh lint --changed` each narrow to the change, on caches of
// their own. The scoped lint's prettier cache is its own for the same reason:
// prettier rewrites its cache file whole as well.
// What the ignore rules are asserted against: every cache file this package writes, wherever it is
// written from. The gate's, the edit hook's, the scoped lint's and the pre-commit hook's — a cache
// file that is not ignored is committed, or spell-checked, which is a red gate with nothing
// misspelled in the tree.
const IGNORED_CACHE_FILES: ReadonlyArray<string> = [
	...GATE_CACHE_FILES,
	ESLINT_EDIT_CACHE_FILE,
	ESLINT_RELATED_CACHE_FILE,
	ESLINT_RELATED_FIX_CACHE_FILE,
	PRETTIER_CACHE_FILE,
	PRETTIER_RELATED_CACHE_FILE,
	CSPELL_COMMIT_CACHE_FILE,
	ESLINT_COMMIT_CACHE_FILE,
]

// `--cache --cache-strategy content` is one convention rather than two coincidences: cspell adopted
// eslint's spelling for its own cache flags, so the pair is single-sourced here.
const CONTENT_CACHE_FLAGS = ['--cache', '--cache-strategy', 'content'] as const
const CACHE_LOCATION_FLAG = '--cache-location'

// Every location is written with these same four flags — the eslint, prettier and spell-check caches
// of the gate, the scoped lint, the edit hook and the pre-commit hook — so the sequence is built here
// once. Spelled out per location, a fix to the order would have to be made once per location and
// each copy fails silently: a flag and its value are one unit, and a wrong order makes the tool read
// `--cache-strategy` as the file name rather than erroring.
function content_cache_flags(cache_file: string): ReadonlyArray<string> {
	return [...CONTENT_CACHE_FLAGS, CACHE_LOCATION_FLAG, cache_file]
}

const ESLINT_CACHE_FLAGS = content_cache_flags(ESLINT_CACHE_FILE)
const ESLINT_EDIT_CACHE_FLAGS = content_cache_flags(ESLINT_EDIT_CACHE_FILE)
const ESLINT_RELATED_CACHE_FLAGS = content_cache_flags(ESLINT_RELATED_CACHE_FILE)
const ESLINT_RELATED_FIX_CACHE_FLAGS = content_cache_flags(ESLINT_RELATED_FIX_CACHE_FILE)
const TS_CACHE_FLAGS = ['--incremental', '--tsBuildInfoFile', TS_BUILD_INFO_FILE] as const
const CSPELL_CACHE_FLAGS = content_cache_flags(CSPELL_CACHE_FILE)
const PRETTIER_CACHE_FLAGS = content_cache_flags(PRETTIER_CACHE_FILE)
const PRETTIER_RELATED_CACHE_FLAGS = content_cache_flags(PRETTIER_RELATED_CACHE_FILE)
const CSPELL_COMMIT_CACHE_FLAGS = content_cache_flags(CSPELL_COMMIT_CACHE_FILE)
const ESLINT_COMMIT_CACHE_FLAGS = content_cache_flags(ESLINT_COMMIT_CACHE_FILE)

// `josh lint:rule`'s own cache and report directory, under `node_modules` so no ignore rule has to
// name it: its `--rule` override changes every entry's config hash, so on the gate's file each run
// would leave the gate a cold lint. The workers are its `--concurrency`, and its registration claims
// the whole-tree scan's cores and memory once per worker. A `--paths` run lints on a cache of its
// own, so a subset run never rewrites the whole run's cache, whose unvisited entries eslint may drop.
const LINT_RULE_DIRECTORY = 'node_modules/.cache/josh/lint-rule'
const LINT_RULE_CACHE_FILE = `${LINT_RULE_DIRECTORY}/.eslintcache`
const LINT_RULE_CACHE_FLAGS = content_cache_flags(LINT_RULE_CACHE_FILE)
const LINT_RULE_PATHS_CACHE_FILE = `${LINT_RULE_DIRECTORY}/.eslintcache-paths`
const LINT_RULE_PATHS_CACHE_FLAGS = content_cache_flags(LINT_RULE_PATHS_CACHE_FILE)
const LINT_RULE_WORKERS = 2

export type { CommandCategory, CommandEntry, CommandUsage, GateCacheSpec }
// The gate's cache files are exported one by one as well as as a list, because `josh bench` clears
// them per target: the lint step writes only the eslint one, so a target
// that cleared the list would report a cold type check as the lint's own cost. The edit hook's cache
// stays private; the scoped lint cache is exported because #2060 shares its completed file between
// worktrees, but it still never overlaps the gate's distinct cache location. The pre-commit hook's
// eslint cache is exported because the hook re-reads a red report against it (#4407).
export {
	COMMAND_AUDIENCES,
	COMMAND_SIDE_EFFECTS,
	CSPELL_CACHE_FILE,
	CSPELL_CACHE_FLAGS,
	CSPELL_COMMIT_CACHE_FLAGS,
	ESLINT_CACHE_FILE,
	ESLINT_CACHE_FLAGS,
	ESLINT_COMMIT_CACHE_FILE,
	ESLINT_COMMIT_CACHE_FLAGS,
	ESLINT_EDIT_CACHE_FLAGS,
	ESLINT_RELATED_CACHE_FLAGS,
	ESLINT_RELATED_CACHE_FILE,
	ESLINT_RELATED_FIX_CACHE_FILE,
	ESLINT_RELATED_FIX_CACHE_FLAGS,
	ESLINT_UNTYPED_CACHE_FILE,
	GATE_CACHE_FILES,
	GATE_CACHE_SPECS,
	GATE_COMMAND,
	IGNORED_CACHE_FILES,
	LINT_RULE_CACHE_FILE,
	LINT_RULE_CACHE_FLAGS,
	LINT_RULE_DIRECTORY,
	LINT_RULE_PATHS_CACHE_FILE,
	LINT_RULE_PATHS_CACHE_FLAGS,
	LINT_RULE_WORKERS,
	OPTIONAL_ENV_FILE_FLAGS,
	PRETTIER_CACHE_FILE,
	PRETTIER_CACHE_FLAGS,
	PRETTIER_RELATED_CACHE_FILE,
	PRETTIER_RELATED_CACHE_FLAGS,
	SHARED_CACHE_SPECS,
	TS_BUILD_INFO_FILE,
	TS_CACHE_FLAGS,
}
