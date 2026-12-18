import path from 'node:path'

// Where `josh role:rules` (joshuafolkken/kit#9871) writes each role's ranked rule lines, and how a
// written file names the rules it lists. Kept apart from `role-rules.ts` so a launcher reading one file
// does not load every rule row.
//
// **The directory is kit-only.** `docs/maintainers/` is outside the package's `files`, so a ranking
// drawn from kit's own hook ledger never reaches a consumer; `.claude/agents/`, `CLAUDE.md` and
// `prompts/` all ship whole.

const DIRECTORY = 'docs/maintainers/role-rules'
const EXTENSION = '.md'
const LISTED_PATTERN = /^- `(?<rule>[^`]+)`/u

function file_name(key: string): string {
	return `${key}${EXTENSION}`
}

function path_of(key: string): string {
	return path.join(DIRECTORY, file_name(key))
}

// The key a written file is named by, `undefined` for any other file in the directory.
function key_of(name: string): string | undefined {
	return name.endsWith(EXTENSION) ? name.slice(0, -EXTENSION.length) : undefined
}

// The rules a written file lists, in its order.
function listed_of(text: string): Array<string> {
	return text
		.split('\n')
		.map((line) => LISTED_PATTERN.exec(line)?.groups?.['rule'])
		.filter((rule) => rule !== undefined)
}

const role_rules_files = { DIRECTORY, file_name, key_of, listed_of, path_of }

export { role_rules_files }
