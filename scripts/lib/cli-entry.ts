import { fileURLToPath } from 'node:url'

// The one place a command entry reads `process.argv` (joshuafolkken/kit#9557): whether the running
// script is this module, and the arguments after node and the script path. `main-guard.ts` reads
// `if (cli_entry.is_main(` as a main guard, so a guarded entry stays unsafe to import.

const SCRIPT_INDEX = 1
const ARGUMENT_OFFSET = 2

// True when `meta_url` (the caller's `import.meta.url`) is the script node was started with.
function is_main(meta_url: string): boolean {
	return process.argv[SCRIPT_INDEX] === fileURLToPath(meta_url)
}

// The command's own arguments: argv without node and the script path.
function command_arguments(): Array<string> {
	return process.argv.slice(ARGUMENT_OFFSET)
}

// The script path and its arguments, as a respawn of the same command passes them.
function invocation(): Array<string> {
	return process.argv.slice(SCRIPT_INDEX)
}

const cli_entry = { is_main, command_arguments, invocation }

export { cli_entry }
