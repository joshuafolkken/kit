import { issue_citation } from './issue-citation'

// A quoted phrase. An apostrophe between two Latin letters is a contraction ("Let's", "don't"), never a
// quotation mark, as `no-filing-declaration.ts` reads it: so "Let's fix it, but don't file it" keeps
// its words.
const QUOTED = /「[^「」\n]*」|『[^『』\n]*』|"[^"\n]*"/gu
const SINGLE_QUOTED = /(?<![A-Za-z])'(?:[^'\n]|(?<=[A-Za-z])'(?=[A-Za-z]))*'(?![A-Za-z])/gu

// A task notification the harness put in the same prompt as the person's sentence: its text (task ids,
// paths) is not their words, and left in it can read as a chosen option (joshuafolkken/kit#9976).
const NOTICE_BLOCK = /<task-notification>[\s\S]*?<\/task-notification>/gu

// **The person's own words in a prompt** — the lines outside fenced blocks and quote lines, with code
// spans and quoted phrases removed, so a phrase shown, quoted or asked about is not read as said. Held
// apart from `unasked-filing.ts` so a hook that needs only this reads no run machinery
// (`scripts/hooks/person-instruction.ts`).
function of(prompt: string): string {
	return issue_citation
		.prose_lines(prompt.replaceAll(NOTICE_BLOCK, ''))
		.join('\n')
		.replaceAll(/(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/gu, '')
		.replaceAll(QUOTED, '')
		.replaceAll(SINGLE_QUOTED, '')
		.trim()
}

// **The prose lines the person wrote wholly in their own words**, each trimmed: a line a quote or a
// code span sits in is left out whole, so cutting the quote can never turn a line into another
// instruction (`please 'do not' release` is not `please release`).
function whole_lines(prompt: string): ReadonlyArray<string> {
	return issue_citation
		.prose_lines(prompt)
		.map((line) => line.trim())
		.filter((line) => of(line) === line)
}

// The person's own words NFKC-normalized, so full-width letters and stops count as their plain forms:
// the one reading the no-filing declaration is recorded on and revokes a standing instruction on.
function normalized(prompt: string): string {
	return of(prompt).normalize('NFKC')
}

const own_words = { normalized, of, whole_lines }

export { own_words }
