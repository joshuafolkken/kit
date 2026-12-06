// The names a code file declares below its top level — a function's parameters and an indented
// `const` / `let` (joshuafolkken/kit#9442): a comment naming one in backticks names that declaration, not a
// renamed top-level word of the same spelling. `review-readers-scan.ts`'s `declarations` reads top level only.

const PARAMETER_LIST = /\bfunction\*?\s+\w+\s*(?:<[^>]*>)?\((?<text>[^)]*)\)/gu
const PARAMETER_NAME = /(?:^|[,{]\s*)(?:readonly\s+)?(?<text>[A-Za-z_$][\w$]*)\??\s*[:=,}]/gu
const LOCAL = /^[\t ]+(?:const|let)\s+(?<text>[A-Za-z_$][\w$]*)/gmu

function is_text(value: string | undefined): value is string {
	return value !== undefined
}

function groups_of(source: string, pattern: RegExp): Array<string> {
	return [...source.matchAll(pattern)].map((match) => match.groups?.['text']).filter(is_text)
}

function local_names(source: string): Array<string> {
	const parameters = groups_of(source, PARAMETER_LIST).flatMap((text) =>
		groups_of(text, PARAMETER_NAME),
	)

	return [...parameters, ...groups_of(source, LOCAL)]
}

const prose_stale_locals = { local_names }

export { prose_stale_locals }
