import { get_exit_code } from './git-execa-error'
import { git_spawn } from './git-spawn'

// **A checkpoint never commits an unresolved conflict.** `git add -A` stages a conflicted file as it
// stands, markers and all, and a checkpoint skips lefthook — so the checkpoint itself reads the staged
// files for a line that opens or closes a conflict, and refuses with the files named. The `=======`
// split is not read: it is also a Markdown heading underline, and git never writes one without both ends.
const MARKER = '^(<{7}|>{7})( |$)'
// `git grep` exits 1 when nothing matches; any other exit is a search that never ran.
const GREP_NO_MATCH_EXIT = 1
// A non-ASCII path printed as is, so the two lists below compare and the refusal names a real file.
const UNQUOTED_PATHS = ['-c', 'core.quotePath=false']

function lines_of(output: string): Array<string> {
	return output === '' ? [] : output.split('\n')
}

// The files this commit carries — added, changed or renamed, not deleted.
async function staged(): Promise<Array<string>> {
	const diff = [...UNQUOTED_PATHS, 'diff', '--cached', '--name-only', '--diff-filter=d']

	return lines_of(await git_spawn.read(diff))
}

// The indexed text files holding a marker line, read from the index so the staged content is what counts.
async function marked(): Promise<Array<string>> {
	try {
		return lines_of(
			await git_spawn.read([...UNQUOTED_PATHS, 'grep', '--cached', '-I', '-l', '-E', MARKER]),
		)
	} catch (error) {
		if (get_exit_code(error) === GREP_NO_MATCH_EXIT) return []
		throw error
	}
}

async function unresolved(): Promise<Array<string>> {
	const [files, hits] = await Promise.all([staged(), marked()])
	const carried = new Set(files)

	return hits.filter((file) => carried.has(file))
}

async function refuse_unresolved(): Promise<void> {
	const files = await unresolved()

	if (files.length === 0) return

	throw new Error(
		`conflict markers remain in ${files.join(', ')}; nothing was committed — resolve them, then run the checkpoint again`,
	)
}

const git_checkpoint_markers = { refuse_unresolved }

export { git_checkpoint_markers }
