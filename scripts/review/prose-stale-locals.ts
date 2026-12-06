// The names a code file declares below its top level — a function's parameters and an indented
// `const` / `let` (joshuafolkken/kit#9442): a comment naming one in backticks names that declaration, not a
// renamed top-level word of the same spelling. `review-readers-scan.ts`'s `declarations` reads top level only.

// A parameter list may hold one level of parentheses: a callback's own `(value: T) => void` type.
const FUNCTION_PARAMETERS = /\bfunction\*?\s+\w+\s*(?:<[^>]*>)?\((?<text>(?:[^()]|\([^()]*\))*)\)/gu
const CALLBACK_PARAMETERS = /\([^()]*\)/gu
// An arrow expression follows `=`, `(`, `,`, `>` or `async`; one after a `:` is a function type, no declaration.
const ARROW_PARAMETERS = /(?<=[=(,>] ?|\basync )\((?<text>[^()]*)\)\s*(?::[^=;]+)?=>/gu
const PARAMETER_START = /^[\s{]*(?:readonly\s+)?(?<text>[A-Za-z_$][\w$]*)/u
const LOCAL = /^[\t ]+(?:const|let)\s+(?<text>[A-Za-z_$][\w$]*)/gmu
const TYPE_LITERAL = /:\s*\{[^{}]*\}/gu
const GENERIC_ARGUMENTS = /<[^<>]*>/gu
const SEPARATOR = ','

function is_text(value: string | undefined): value is string {
	return value !== undefined
}

function texts_of(source: string, pattern: RegExp): Array<string> {
	return [...source.matchAll(pattern)].map((match) => match.groups?.['text']).filter(is_text)
}

// Each comma-separated piece of a parameter list starts with its name (a destructured entry too);
// a comma inside a type (`Map<string, number>`, `: { a: string, b: number }`) separates no parameter.
function names_of(list: string): Array<string> {
	return list
		.replaceAll(TYPE_LITERAL, '')
		.replaceAll(GENERIC_ARGUMENTS, '')
		.replaceAll(CALLBACK_PARAMETERS, '')
		.split(SEPARATOR)
		.map((piece) => PARAMETER_START.exec(piece)?.groups?.['text'])
		.filter(is_text)
}

function local_names(source: string): Array<string> {
	const lists = [...texts_of(source, FUNCTION_PARAMETERS), ...texts_of(source, ARROW_PARAMETERS)]

	return [...lists.flatMap((list) => names_of(list)), ...texts_of(source, LOCAL)]
}

const prose_stale_locals = { local_names }

export { prose_stale_locals }
