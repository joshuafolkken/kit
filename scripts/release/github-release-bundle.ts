import { fileURLToPath } from 'node:url'
import { package_path } from '#scripts/init/init-paths'
import { build } from 'esbuild'

// **`josh release:github` as one file plain `node` runs.** publish.yml's `create-release` holds
// `contents: write`, so it installs nothing (joshuafolkken/kit#9793): `pack`, which holds no
// credentials, writes this bundle beside the tarball and `create-release` runs it. The release code
// and the packages inlined into it still run with the write token; no install script, store cache
// or other repository code does. Every dependency is inlined, so the file needs no `node_modules`. esbuild is a dependency
// of kit, so a repository that publishes builds it without one of its own. The CLI's main guard
// compares `argv[1]` with the bundle's resolved location, so it is run by a path with no symlink in it.

const CLI_SOURCE = 'scripts/release/github-release-cli.ts'
const ARGUMENT_START = 2
const SUCCESS_EXIT_CODE = 0
const USAGE_EXIT_CODE = 1
const HELP_FLAGS: ReadonlySet<string | undefined> = new Set(['--help', '-h'])
const USAGE = 'Usage: josh release:bundle <out-file>'

function usage_exit_code(argument: string | undefined): number {
	console.info(USAGE)

	return HELP_FLAGS.has(argument) ? SUCCESS_EXIT_CODE : USAGE_EXIT_CODE
}

async function bundle(out_file: string): Promise<void> {
	await build({
		entryPoints: [package_path(CLI_SOURCE)],
		outfile: out_file,
		bundle: true,
		platform: 'node',
		format: 'esm',
		target: 'node22',
		logLevel: 'warning',
	})
}

async function run_argv(argv: ReadonlyArray<string>): Promise<number> {
	const [out_file, ...rest] = argv.slice(ARGUMENT_START)

	if (out_file === undefined || out_file.startsWith('-') || rest.length > 0) {
		return usage_exit_code(out_file)
	}

	await bundle(out_file)

	return SUCCESS_EXIT_CODE
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run_argv(argv)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv)

const github_release_bundle = { bundle, run_argv }

export { github_release_bundle }
