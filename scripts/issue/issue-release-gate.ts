import { issue_body_keys } from './issue-body-keys'
import { issue_cite } from './issue-cite'
import { size_estimate } from './size-estimate'

// An issue that builds on a fix usable only once a published release carries it waits for that release:
// a closed blocker or a merged pull request says nothing about whether a release contains the merge
// (joshuafolkken/kit#9718 was picked up after its blocker closed, before the release existed). The body
// names the pull request under the background heading; the pickup holds the issue until the latest
// published GitHub Release contains that pull request's merge commit.
//
// The readers that hold an issue back are synchronous and see only the body, so the network facts are
// read ahead by `issue-release-prime.ts` wherever bodies first arrive, beside the sample gate's prime.
// A body nobody primed reads as waiting: offering it early is the defect this guards.

const VALUE_PATTERN = /^#(?<cited>[1-9]\d*)$/u

// The declaration texts are functions, not module consts: the session language may change after
// import (joshuafolkken/kit#9800).
function prefix(): string {
	return issue_body_keys.prefix('release_gate')
}

function declaration(): string {
	return `${prefix()} #<PR>`
}

// The refusal ends in a line ready to paste (joshuafolkken/kit#5225).
function malformed(): string {
	return `\`${prefix()}\` must read \`#<PR>\`, the pull request a published release must contain\n${prefix()} #5198`
}

// `unread`: nothing primed it yet, or the read failed; `unreleased`: read, and no published release
// contains the merge — an unmerged pull request included.
interface ReleaseWait {
	kind: 'unread' | 'unreleased'
	cited: number
}

// Whether the latest published release contains the cited pull request; absent is unread.
const released_by_pull = new Map<number, boolean>()

function declared_value(body: string): string | undefined {
	return size_estimate.declared(body, prefix())
}

function value_of(body: string | undefined): string {
	return body === undefined ? '' : (declared_value(body) ?? '')
}

// The pull request the body waits on, or `undefined` when it declares none or the value does not parse
// — a malformed one is refused at filing, and holding a hand-edited one forever would lose the issue.
function cited_of(body?: string): number | undefined {
	const cited = VALUE_PATTERN.exec(value_of(body))?.groups?.['cited']

	return cited === undefined ? undefined : Number(cited)
}

function problems(body: string): ReadonlyArray<string> {
	const value = declared_value(body)

	return value === undefined || VALUE_PATTERN.test(value) ? [] : [malformed()]
}

// The pull requests the bodies wait on that have not been read released, one each. A release never
// stops containing a commit, so a released one is not read again.
function unread_of(bodies: ReadonlyArray<string | undefined>): ReadonlyArray<number> {
	const cited = bodies.map((body) => cited_of(body)).filter((pr) => pr !== undefined)

	return [...new Set(cited)].filter((pr) => released_by_pull.get(pr) !== true)
}

// Keeps what a prime read; `undefined` — a failed read — leaves it unread.
function record(pr: number, released: boolean | undefined): void {
	if (released === undefined) released_by_pull.delete(pr)
	else released_by_pull.set(pr, released)
}

// What the body still waits on, or `undefined` when it declares nothing or its release is published.
function wait_of(body?: string): ReleaseWait | undefined {
	const cited = cited_of(body)

	if (cited === undefined) return undefined

	const is_released = released_by_pull.get(cited)

	if (is_released === undefined) return { kind: 'unread', cited }

	return is_released ? undefined : { kind: 'unreleased', cited }
}

// Why the body waits, for a reader that cites the issue itself.
function reason_of({ kind, cited }: ReleaseWait): string {
	const subject = issue_cite.plain_for('linked', cited)

	return kind === 'unread'
		? `until the release of ${subject} is read`
		: `until a published release contains ${subject}`
}

function reset(): void {
	released_by_pull.clear()
}

const issue_release_gate = {
	declaration,
	problems,
	reason_of,
	record,
	reset,
	unread_of,
	wait_of,
}

export type { ReleaseWait }
export { issue_release_gate }
