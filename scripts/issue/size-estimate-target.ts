import { split_assess } from '#scripts/split/split-assess'
import { issue_body_keys, type IssueBodyValue } from './issue-body-keys'

// joshuafolkken/kit#7925: the kinds a no-split reason opens with — the cases where not splitting is the
// better deal. The "kind, separator, reason" judgment is shared with an epic's declared order
// (`epic-chain-kind.ts`), which passes its own kinds. A projection alone never flips the default to
// split (joshuafolkken/kit#9186); a merged lane is judged by pace (`lane-pace.ts`).
const { REASON_PREFIX } = split_assess
const KIND_NAMES = ['cannot_split', 'better_unsplit', 'slower_overall'] as const
const KINDS = KIND_NAMES.flatMap((name) => issue_body_keys.value_variants(name))
const LEADING_SEPARATOR = /^[\s—:：-]+/u
const ONLY_PLACEHOLDERS = /^(?:<[^<>]*>[\s—:：-]*)+$/u

// Whether what follows a kind is a separator and then the reason itself.
function follows_kind(rest: string): boolean {
	const reason = rest.replace(LEADING_SEPARATOR, '')

	return reason !== '' && reason !== rest
}

// The kind among `names` (either column) the reason opens with, followed by a separator and the reason
// itself; `undefined` with no such kind or no reason.
function kind_among(reason: string, names: ReadonlyArray<IssueBodyValue>): string | undefined {
	return names
		.flatMap((name) => issue_body_keys.value_variants(name))
		.find((kind) => reason.startsWith(kind) && follows_kind(reason.slice(kind.length)))
}

// Whether the reason, past any kind it opens with, is nothing but a template's `<…>` placeholders; one
// that only opens with a tag (`<style> and …`) is a reason (joshuafolkken/kit#9264).
function is_unfilled(reason: string): boolean {
	const kind = KINDS.find((name) => reason.startsWith(name)) ?? ''

	return ONLY_PLACEHOLDERS.test(reason.slice(kind.length).replace(LEADING_SEPARATOR, ''))
}

// `names` as the `<kind>` alternatives a refusal lists.
function kind_list(names: ReadonlyArray<IssueBodyValue>): string {
	return names.map((name) => `\`${issue_body_keys.value(name)}\``).join(' / ')
}

// The no-split declaration every size refusal asks for: a kind, then the reason, which passes the
// guide, the cap and the bar alike.
function reason_hint(): string {
	return `\`${REASON_PREFIX} <kind> — <理由>\` (<kind>: ${kind_list(KIND_NAMES)})`
}

const size_estimate_target = { KINDS, is_unfilled, kind_among, kind_list, reason_hint }

export { size_estimate_target }
