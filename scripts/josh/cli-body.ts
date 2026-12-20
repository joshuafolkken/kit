import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { git_location_environment } from '#scripts/git/git-location-environment'
import { git_spawn_sync } from '#scripts/git/git-spawn-sync'
import { error_text } from '#scripts/lib/error-message'
import { stdin_text } from '#scripts/lib/stdin-text'
import { scratch_path } from '#scripts/scratch/scratch-path'

type BodyRead = { text: string } | { problem: string }

// A body — an Issue comment, a PR comment, a notification message — handed to a command as an inline
// double-quoted shell argument is **evaluated by the shell before the command ever sees it**.
// The observed damage is not a mangled string: a PR comment posted with
// `gh api … -f body="… \`pnpm josh ms\` …"` had part of its own text run as git commands, which
// switched a lane's work tree onto `main` and stopped the run.
//
// So every command that takes a body offers a path-shaped way in, and this module is the one that
// reads it. It exists as a module rather than per entry point because `epic-cli.ts` already had the
// reader for `--rationale-file` / `--decision-file`, and a second copy is the clone `CLAUDE.md`
// prohibits — in the one place where two copies would disagree about what `-` means.

// `-` reads stdin, matching `gh issue create --body-file -`. Shared by every `*-file` flag rather
// than spelled out per flag, so the stdin form cannot come to mean one thing under one and something
// else under another.
const STDIN_PATH = '-'
// `git check-ignore -q` exits 1 for a path inside the repository that no rule ignores.
const NOT_IGNORED_EXIT_CODE = 1
// Stands in for a body file name `scratch:path` would refuse, such as one with a space.
const SCRATCH_NAME_PLACEHOLDER = '<name>'

// The escape a caller writes when the body has to stay one shell token. It is expanded for the
// **inline** form only: a file already holds real newlines, and expanding there would rewrite a
// literal backslash-n that the author put in the body on purpose.
const ESCAPED_NEWLINE = String.raw`\n`

// **The path is resolved and checked before it is opened**, rather than handed to `readFileSync` as
// it arrived. The value comes from a command line an agent composed, so the failure worth guarding is
// a wrong path reaching the file system unexamined — a missing path, or a directory. What comes back
// instead is one sentence naming the resolved path, which is the difference between a completion
// notification that fails legibly and one that dies on a raw `ENOENT` mid-merge.
//
// **The check refuses those two, not "everything that is not a regular file."** `epic --rationale-file`
// accepted any readable path before this module existed, and the two spellings a run actually reaches
// for are not regular files: `--rationale-file /dev/stdin` is a character device or a symlink to a
// pipe, and a `<(…)` process substitution arrives as the FIFO `/dev/fd/63`. An `isFile()` test rejects
// both with `Not a readable file`, which is a regression dressed as a guard — so the test is
// `isDirectory()`, and anything else readable is opened exactly as it was before.
//
// **A regular file inside a work tree that git does not ignore is refused** (joshuafolkken/kit#6055).
// Sessions kept writing bodies into an untracked `scratchpad/` beside the code, where `git status`
// carries them and a commit can sweep them up. The refusal sits in this reader rather than in a rule
// per writer, and every `*-file` flag reads through it (joshuafolkken/kit#6056). git answers whether the path is
// ignored, so no second ignore table exists: exit 1 alone refuses — 0 is ignored, 128 is no
// repository, and a timeout is no answer. Devices and FIFOs are never asked about.
function is_unignored_in_tree(resolved: string): boolean {
	const result = git_spawn_sync.run(
		['-C', path.dirname(resolved), 'check-ignore', '-q', resolved],
		{ env: git_location_environment.location_free_environment() },
	)

	return result.exit_code === NOT_IGNORED_EXIT_CODE
}

// The name the refusal hands to `scratch:path`: the file's own when that command accepts it.
function scratch_name(resolved: string): string {
	const name = path.basename(resolved)

	return scratch_path.is_file_name(name) ? name : SCRATCH_NAME_PLACEHOLDER
}

function read_body_file(raw_path: string): string {
	const resolved = path.resolve(raw_path)
	const stats = statSync(resolved, { throwIfNoEntry: false })

	if (stats === undefined || stats.isDirectory()) {
		throw new Error(`Not a readable file: ${resolved}`)
	}

	if (stats.isFile() && is_unignored_in_tree(resolved)) {
		throw new Error(
			`Body file in the work tree and not git-ignored: ${resolved} — write it to the path \`pnpm josh scratch:path ${scratch_name(resolved)}\` prints instead.`,
		)
	}

	return readFileSync(resolved, 'utf8')
}

function read_file_or_stdin(raw_path: string): string {
	return raw_path === STDIN_PATH ? stdin_text.read_all() : read_body_file(raw_path)
}

// The non-throwing read, for a caller that turns an unreadable or refused body into its own exit:
// the refusal's sentence is carried out, so `issue:file` and the rest do not replace it with a
// vaguer one of their own.
function read_result(raw_path: string): BodyRead {
	try {
		return { text: read_file_or_stdin(raw_path) }
	} catch (error) {
		return { problem: error_text.message_of(error) }
	}
}

function expand_escaped_newlines(raw: string): string {
	return raw.replaceAll(ESCAPED_NEWLINE, '\n')
}

// A flag counts as given only when it carries text, so `--body ''` is not an answer.
function has_value(raw: string | undefined): boolean {
	return raw !== undefined && raw.length > 0
}

// The inline half, kept apart so `resolve` reads as the one decision it makes: file or not.
//
// Trim the raw argument before expanding escapes so quoting slack disappears while the author's
// escaped newlines survive, including a trailing newline in `--notify-message "…\n"`.
function resolve_inline(inline: string | undefined): string | undefined {
	return inline === undefined ? undefined : expand_escaped_newlines(inline.trim())
}

// **Both flags at once is refused rather than ranked.** A precedence rule would let a caller that
// meant the file silently ship the inline string it was trying to get away from, which is the exact
// failure this option exists to remove.
function resolve(input: {
	inline: string | undefined
	file_path: string | undefined
	inline_flag: string
	file_flag: string
}): string | undefined {
	const { inline, file_path } = input

	if (file_path === undefined || file_path.length === 0) return resolve_inline(inline)

	if (has_value(inline)) {
		throw new Error(`Pass ${input.inline_flag} or ${input.file_flag}, not both.`)
	}

	return read_file_or_stdin(file_path)
}

const cli_body = {
	STDIN_PATH,
	read_file_or_stdin,
	read_result,
	has_value,
	resolve,
	expand_escaped_newlines,
}

export { cli_body }
