#!/usr/bin/env tsx
import { fileURLToPath } from 'node:url'
import { scratch_path } from './scratch-path'

// `josh scratch:path <name>` — prints a fresh path ending in `<name>` for a working file a session
// writes and then passes to a `*-file` argument (`issue:comment --body-file`, `epic --decide
// --decision-file`, …). A fixed `.josh/tmp/<name>.md` is shared by every session of the checkout;
// this path is the caller's alone (`scratch-path.ts`).

const ARGV_OFFSET = 2
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const DIRECTORY_PREFIX = 'session-'
const USAGE = 'Usage: josh scratch:path <name>   (a plain file name such as comment.md)'

interface PathPorts {
	cwd: string
	write: (line: string) => void
	error: (line: string) => void
}

function run(argv: ReadonlyArray<string>, ports: PathPorts): number {
	const [name = '', ...rest] = argv

	if (rest.length > 0 || !scratch_path.is_file_name(name)) {
		ports.error(USAGE)

		return FAILURE_EXIT_CODE
	}

	ports.write(scratch_path.fresh(ports.cwd, DIRECTORY_PREFIX, name))

	return SUCCESS_EXIT_CODE
}

function main(argv: ReadonlyArray<string>): void {
	process.exitCode = run(argv, {
		cwd: process.cwd(),
		write: (line) => {
			process.stdout.write(`${line}\n`)
		},
		error: (line) => {
			console.error(line)
		},
	})
}

const scratch_path_cli = { run }

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(ARGV_OFFSET))

export type { PathPorts }
export { scratch_path_cli }
