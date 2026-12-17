// The one spelling of `josh pr:human-merge`'s arguments, read by the command (`pr-human-merge.ts`) and
// by the hook that lets the person's `merge #<N>` line run it (`scripts/hooks/person-instruction.ts`).
// Kept apart so the hook bundle carries no GitHub client.

const COMMAND = 'pr:human-merge'
// `<N> --sha <40-hex head>`: the number has no leading zero, so `#07` and `#7` never pass as one.
const ARGUMENTS_PATTERN = /^(?<number>[1-9]\d*) --sha (?<sha>[0-9a-f]{40})$/u

interface HumanMergeRequest {
	readonly pr_number: number
	readonly head_sha: string
}

// The request the arguments spell, or `undefined` for any other spelling.
function parse(argument_text: string): HumanMergeRequest | undefined {
	const groups = ARGUMENTS_PATTERN.exec(argument_text)?.groups
	if (groups?.['number'] === undefined || groups['sha'] === undefined) return undefined

	return { pr_number: Number(groups['number']), head_sha: groups['sha'] }
}

const pr_human_merge_spelling = { COMMAND, parse }

export type { HumanMergeRequest }
export { pr_human_merge_spelling }
