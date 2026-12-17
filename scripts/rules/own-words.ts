import { issue_citation } from './issue-citation'

// **The person's own words in a prompt** — the lines outside fenced blocks and quote lines, with code
// spans and quoted phrases removed, so a phrase shown, quoted or asked about is not read as said. Held
// apart from `unasked-filing.ts` so a hook that needs only this reads no run machinery
// (`scripts/hooks/person-instruction.ts`).
function of(prompt: string): string {
	return issue_citation
		.prose_lines(prompt)
		.join('\n')
		.replaceAll(/(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/gu, '')
		.replaceAll(/「[^「」\n]*」|『[^『』\n]*』|"[^"\n]*"|'[^'\n]*'/gu, '')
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

const own_words = { of, whole_lines }

export { own_words }
