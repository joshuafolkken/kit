import { mkdirSync, mkdtempSync } from 'node:fs'
import path from 'node:path'
import { JOSH_TMP_DIRECTORY } from '#scripts/lib/josh-temporary-directory'

// **A fresh path for one working file a session writes and passes to a `*-file` argument.**
// Two consultation sessions in one checkout once wrote the same fixed `.josh/tmp/<name>.md` and handed
// each other's file to a command, so one Issue got another's text (joshuafolkken/kit#9166, #9168). Each
// call makes its own directory under the ignored scratch root, so no two calls share a path; the brief
// `run:handoff brief-path` prints and the file `scratch:path` prints both come from here.

const NAME_PATTERN = /^[\w.-]+$/u
const PARENT_NAME = '..'

// The one name a call may ask for: a plain file name, never a path that leaves its fresh directory.
function is_file_name(name: string): boolean {
	return NAME_PATTERN.test(name) && name !== PARENT_NAME && name !== '.'
}

// `<JOSH_TMP_DIRECTORY>/<prefix>XXXXXX/<name>` under `cwd`, relative to it; the directory is made.
function fresh(cwd: string, prefix: string, name: string): string {
	const root = path.join(cwd, JOSH_TMP_DIRECTORY)

	mkdirSync(root, { recursive: true })

	const directory = mkdtempSync(path.join(root, prefix))

	return path.relative(cwd, path.join(directory, name))
}

const scratch_path = { fresh, is_file_name }

export { scratch_path }
