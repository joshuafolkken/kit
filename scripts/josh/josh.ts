import { doctor_consumer } from '#scripts/doctor/doctor-consumer'
import { command_usage } from './command-usage'
import { josh_gh_usage } from './josh-gh-usage'
import { find_package_directory, josh_logic, UNKNOWN_COMMAND_EXIT_CODE } from './josh-logic'
import { josh_read_only } from './josh-read-only'

const ARGV_OFFSET = 2
const { ALL_FLAG } = josh_read_only

// Both halves go to stderr. The help listing is a diagnosis here, not the answer, and a shell
// wiring `--port $(josh port dev)` reads stdout alone, so a command name this kit cannot resolve
// has to leave that stream empty rather than substitute the whole toolkit index (#825).
function handle_unknown(cmd: string): never {
	console.error(josh_logic.format_unknown_command(cmd))
	process.exit(1)
}

// `josh help <command>` prints that one command's usage — the text its reference page renders
// (#3932); a flag in the topic slot is still a listing request (`josh --help --all`).
function print_help(is_all: boolean, is_consumer: boolean, topic: string | undefined): void {
	if (topic === undefined || topic.startsWith('-')) {
		console.info(josh_logic.format_help(is_all, is_consumer))

		return
	}

	console.info(command_usage.format_command_help(topic) ?? handle_unknown(topic))
}

// A line that only asks for usage: a help spelling in the command slot (`josh --help [topic]`), or
// `josh <command> --help`, which answers with that command's usage and runs nothing
// (joshuafolkken/kit#9953).
function is_help_line(cmd: string, rest: ReadonlyArray<string>): boolean {
	return josh_read_only.is_help_request(cmd) || josh_read_only.is_usage_request(rest)
}

// The command whose usage a help line asks for: the word after a help spelling, else the command.
function help_topic(cmd: string | undefined, rest: ReadonlyArray<string>): string | undefined {
	return josh_read_only.is_help_request(cmd) ? rest[0] : cmd
}

// `process.exit` truncates a piped stdout at its buffer size, and the output at risk is the script's
// own — `scripts/gate/verification-gate.ts` writes its per-check blocks
// and its failure summary through this process, and sets `process.exitCode` rather than exiting for
// exactly that reason. Recording the code and letting node exit when the loop drains keeps every
// byte, and it leaves the last word with a script that finishes work after module evaluation
// returns. It is a function of its own so the assignment does not sit after an `await` in `main`,
// where `require-atomic-updates` reads any write to `process` as a possible race.
function record_exit_code(exit_code: number): void {
	if (exit_code !== 0) process.exitCode = exit_code
}

// `run_command` answers with a number for a shell command and a promise for a script it runs in
// this same process; `await` covers both, and the argv slice is taken
// before it because the in-process branch replaces `process.argv` with the script's own.
async function main(): Promise<void> {
	const cmd = process.argv[ARGV_OFFSET]
	const is_consumer = doctor_consumer.is_kit_consumer(find_package_directory(process.cwd()))
	const subcommand_arguments = process.argv.slice(ARGV_OFFSET + 1)

	if (!cmd || is_help_line(cmd, subcommand_arguments)) {
		print_help(process.argv.includes(ALL_FLAG), is_consumer, help_topic(cmd, subcommand_arguments))

		return
	}

	const exit_code = await josh_gh_usage.recorded(
		cmd,
		subcommand_arguments,
		async () => await josh_logic.run_command(cmd, subcommand_arguments, is_consumer),
	)

	if (exit_code === UNKNOWN_COMMAND_EXIT_CODE) handle_unknown(cmd)

	record_exit_code(exit_code)
}

await main()
