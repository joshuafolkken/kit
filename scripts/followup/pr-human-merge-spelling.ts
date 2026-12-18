// The one spelling of `josh pr:human-merge`'s arguments, read by the command (`pr-human-merge.ts`) and
// by the hook that lets the person's merge line run it (`scripts/hooks/person-instruction.ts`).
// Kept apart so the hook bundle carries no GitHub client.

const COMMAND = 'pr:human-merge'
// `<N> --prompted-at <ISO time>`: the number has no leading zero, so `#07` and `#7` never pass as
// one; the time is the transcript's UTC spelling of the person's prompt, which the hook checks.
const ARGUMENTS_PATTERN =
	/^(?<number>[1-9]\d*) --prompted-at (?<at>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z)$/u

interface HumanMergeRequest {
	readonly pr_number: number
	readonly prompted_at: string
}

// The request the arguments spell, or `undefined` for any other spelling.
function parse(argument_text: string): HumanMergeRequest | undefined {
	const groups = ARGUMENTS_PATTERN.exec(argument_text)?.groups
	if (groups?.['number'] === undefined || groups['at'] === undefined) return undefined

	return { pr_number: Number(groups['number']), prompted_at: groups['at'] }
}

const pr_human_merge_spelling = { COMMAND, parse }

export type { HumanMergeRequest }
export { pr_human_merge_spelling }
