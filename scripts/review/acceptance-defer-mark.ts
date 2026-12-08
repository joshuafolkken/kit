// The two lines `josh issue:defer` writes (joshuafolkken/kit#9146): the mark at the end of a criterion
// naming where it moved, and the reference line the issue it moved to takes it over by. Kept apart from
// `acceptance-map.ts` so the issue watch — which runs in the hook — can tell them from a person's edit
// without loading the acceptance map (joshuafolkken/kit#9586).

const PATTERN = /\s→\s(?<target>(?:[\w.-]+\/[\w.-]+)?#\d+)$/u
const REFERENCE_LABEL = '引き継ぎ:'

function strip(line: string): string {
	return line.replace(PATTERN, '')
}

function is_reference(line: string): boolean {
	return line.startsWith(`${REFERENCE_LABEL} `)
}

const acceptance_defer_mark = {
	PATTERN,
	REFERENCE_LABEL,
	is_reference,
	strip,
}

export { acceptance_defer_mark }
