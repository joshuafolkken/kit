import type { CommandEntry } from './josh-command-types'

const VERSIONING_COMMANDS: Record<string, CommandEntry> = {
	bump: {
		script: 'scripts/version/bump-version-main.ts',
		description: 'Bump package version',
		category: 'Versioning',
		reference: ['[major|minor|patch]', 'maintainer', ['files']],
		usage: { examples: [{ arguments: 'major' }, { arguments: 'minor' }, { arguments: 'patch' }] },
	},
	version: {
		script: 'scripts/version/version-check.ts',
		description: 'Show kit versions; --upgrade updates the global and project install',
		category: 'Versioning',
		reference: ['[--upgrade]', 'developer', ['files', 'network', 'processes']],
		usage: {
			examples: [
				{ arguments: '' },
				{
					arguments: '--upgrade',
					note: 'upgrade global + project to latest, then re-run fix-gh-packages',
				},
			],
			flags: [
				{
					names: ['--upgrade'],
					description:
						'upgrade both the global install (`pnpm add -g`) and the project devDependency (`pnpm add -D` + `fix-gh-packages`); already-current or not-installed targets are skipped.',
				},
			],
		},
	},
	// The two steps `version --upgrade` and `josh adopt` run after `pnpm add -D <kit>`. Named as
	// `pnpm josh <command>` rather than a path resolved up front, so each resolves kit from the tree
	// that install left — the install may prune the store the running kit and its tsx came from.
	'version:gh-packages': {
		script: 'scripts/gh/fix-gh-packages-cli.ts',
		description:
			'Rewrite GitHub Packages tarball URLs in pnpm-lock.yaml for the scopes .npmrc routes there',
		category: 'Versioning',
		reference: ['', 'automation', ['files', 'network']],
		usage: { examples: [{ arguments: '', note: 'run by version --upgrade after the install' }] },
	},
	'version:peer-floor': {
		script: 'scripts/version/peer-floor-raise-cli.ts',
		description:
			"Raise the package's peerDependencies floor to the version the install left in node_modules",
		category: 'Versioning',
		reference: ['<package>', 'automation', ['files']],
		usage: {
			examples: [
				{ arguments: '@joshuafolkken/kit', note: 'run by version --upgrade in an add-on' },
			],
		},
	},
	// A `script` entry, not a shell one: script paths resolve against the kit package root, so this
	// keeps working from a consumer repo where the file lives under node_modules. The registry
	// probes need NODE_AUTH_TOKEN for any `@joshuafolkken/*` dependency; `josh latest` exports it
	// before chaining here, exactly as it already does for `latest:update`.
	ranges: {
		script: 'scripts/version/publishable-range-check.ts',
		description:
			'Check that every published dependency range still resolves for a consumer and no peer range falls below an installed toolkit',
		category: 'Versioning',
		reference: ['', 'developer', ['network']],
		usage: { examples: [{ arguments: '' }] },
	},
	// The one place that decides a version. A `script` entry for the same
	// reason `ranges` is one: script paths resolve against the kit package root, so it keeps working
	// from a consumer repository where the file lives under node_modules.
	release: {
		script: 'scripts/release/release-cli.ts',
		description: 'Release the merges main has taken since the version last changed',
		category: 'Versioning',
		reference: ['[--dry-run]', 'maintainer', ['git', 'network', 'release']],
		// `--dry-run` counts and reports only: it fetches, writes and publishes nothing.
		read_only_flags: ['--dry-run'],
		usage: {
			examples: [
				{ arguments: '' },
				{ arguments: '--dry-run', note: 'count and report, write nothing' },
			],
			flags: [
				{
					names: ['--dry-run'],
					description:
						'count and report only; writes nothing, fetches nothing, and creates no work tree.',
				},
				{
					names: ['--help', '-h'],
					description:
						'print the usage line and exit 0 without fetching or releasing. Any other argument is refused with the usage line and a non-zero exit, before anything is fetched.',
				},
			],
		},
	},
	// The machine-readable answer to whether a release is owed, for a run to read (`--json`);
	// `release --dry-run` reports to a person. A `script` entry for the same reason `release` is one.
	'release:scope': {
		script: 'scripts/release/release-scope-main.ts',
		description: 'Say whether a release is owed, from the unreleased merges on main',
		category: 'Versioning',
		reference: ['[--json]', 'automation', ['none']],
		usage: {
			examples: [
				{ arguments: '', note: '→ required | skip | unknown' },
				{ arguments: '--json', note: '{"scope":"…","reason":"…"} on one line' },
			],
		},
	},
	// Run by the release workflows, kit's and the one sync distributes, after a tag has published.
	// Settings come from the environment, so the workflow decides them.
	'release:github': {
		script: 'scripts/release/github-release-cli.ts',
		description: 'Create the GitHub Release for a published tag, with generated notes',
		category: 'Versioning',
		reference: ['', 'automation', ['network', 'release']],
		usage: {
			examples: [
				{ arguments: '', note: 'run by CI with GH_TOKEN, RELEASE_TAG and GITHUB_REPOSITORY set' },
			],
		},
	},
	// Run by publish.yml's `pack`: `create-release` holds `contents: write`, so it runs this one-file
	// build of `release:github` with plain node instead of installing (#9793).
	'release:bundle': {
		script: 'scripts/release/github-release-bundle.ts',
		description: 'Build release:github into one file that plain node runs',
		category: 'Versioning',
		reference: ['<out-file>', 'automation', ['none']],
		usage: {
			examples: [
				{ arguments: '"$RUNNER_TEMP/github-release.mjs"', note: 'run by publish.yml in pack' },
			],
		},
	},
	// Run by publish.yml, kit's and the one sync distributes: josh runs it through kit's own tsx, which
	// a kit that publishes may not have as a dependency of its own (#7303).
	'release:tag': {
		script: 'scripts/release/publish-tag-cli.ts',
		description: 'Print the npm dist-tag a version publishes under, given the current latest',
		category: 'Versioning',
		reference: ['<version> <latest>', 'automation', ['none']],
		usage: {
			examples: [{ arguments: '1.2.0 1.1.0', note: '→ latest' }],
		},
	},
}

export { VERSIONING_COMMANDS }
