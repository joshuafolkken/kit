import { git_gh_repo } from '#scripts/gh/git-gh-repo'
import { issue_auto_ok } from '#scripts/issue/issue-auto-ok'
import { issue_cite } from '#scripts/issue/issue-cite'
import { AUTO_OK_LABEL, has_label_name } from '#scripts/issue/issue-labels'
import { issue_priority_raise } from '#scripts/issue/issue-priority-raise'
import { markdown_section } from '#scripts/issue/markdown-section'
import { telegram_test } from '#scripts/notify/telegram-test'
import type { CliValues } from '#scripts/notify/telegram-test-logic'
import { run_stage } from '#scripts/run/stage/run-stage'

// The `planning` Telegram `issue:plan --planned` sends once the plan is recorded: the first items of
// the plan's change section and the `Next:` line `kickoff` stops on, which the command also prints
// (`next_of`: nothing to type when `backlogrun` picks the issue up). **The command sends it** rather
// than `kickoff` composing a `notify --body=$'…'` by hand from the plan it had just written.

// The change section, at either level a plan writes it — the `##` or the plan's own `###` heading.
const CHANGE_HEADING = /^#{2,3}\s+変更\s*$/u
const ANY_HEADING = /^#{1,6}\s/u
// A top-level list item; an indented one is a detail of the item above it.
const TOP_LEVEL_ITEM = /^(?:[-*+]|\d+\.)\s+(?<text>\S.*)$/u
const SUMMARY_ITEMS = 3
const KICKOFF = 'kickoff'
const PICKED_UP = 'Next: none — backlogrun picks it up (auto-ok)'
const NO_LABEL = 'the Issue carries no `auto-ok` label'
const UNREAD = 'its labels could not be read'

interface PlanNotice {
	issue_number: string
	plan: string
	title: string | undefined
	repo: string | undefined
}

interface IssueRead {
	labels: ReadonlyArray<string>
	body: string
}

// The change section up to its first sub-heading.
function section_body(section: ReadonlyArray<string>): ReadonlyArray<string> {
	const lines = markdown_section.written_fence_free_lines(section.join('\n'))
	const end = lines.findIndex((line) => ANY_HEADING.test(line.trim()))

	return end === -1 ? lines : lines.slice(0, end)
}

// The section's first top-level items, as written; fenced lines never count. A plan without the
// section gives its own first items, so the message never shrinks to the `Next:` line alone.
function summary_of(plan: string): ReadonlyArray<string> {
	const section = markdown_section.written_section_lines_matching(plan, (line) =>
		CHANGE_HEADING.test(line.trim()),
	)
	const lines =
		section.length === 0 ? markdown_section.written_fence_free_lines(plan) : section_body(section)
	const items = lines.map((line) => TOP_LEVEL_ITEM.exec(line)?.groups?.['text'])

	return items.filter((item) => item !== undefined).slice(0, SUMMARY_ITEMS)
}

// Why `backlogrun` does not pick the issue up, or `undefined` when it does: it lists `auto-ok`
// issues, and an exclusion label keeps one out even beside `auto-ok`. Without the label, the filing's
// own `auto-ok` decision names the reason (`issue-auto-ok.ts`); no second classification.
function refusal_of(read: IssueRead): string | undefined {
	const exclusion = issue_auto_ok.exclusion_of(read.labels)

	if (exclusion !== undefined) return exclusion.reason
	if (has_label_name(read.labels, AUTO_OK_LABEL)) return undefined
	const decision = issue_auto_ok.decide({
		...read,
		is_opted_out: false,
		is_cross_repository: false,
	})

	return decision.is_applied ? NO_LABEL : decision.reason
}

// The `Next:` line after a plan: nothing to type when `backlogrun` picks the issue up, else the
// commands that go on from `kickoff` with the reason it does not.
function next_line_of(issue_number: string, read: IssueRead | undefined): string {
	const reason = read === undefined ? UNREAD : refusal_of(read)

	if (reason === undefined) return PICKED_UP
	const refusal = issue_auto_ok.line_of({ is_applied: false, reason })

	return `${run_stage.next_line(KICKOFF, issue_number)} — ${refusal}`
}

async function next_of(issue_number: string): Promise<string> {
	return next_line_of(issue_number, await issue_priority_raise.read_issue(issue_number))
}

function body_of(notice: PlanNotice, next: string): string {
	const items = summary_of(notice.plan).map((item) => `- ${item}`)

	return [...items, next].join('\n')
}

// A `planning` Telegram with its body already written. **One send for every planning announcement** —
// `issue:plan --planned` here and `epic --notify` (`epic-notify.ts`) — so the URL, the title and the
// failure handling cannot drift apart.
interface PlanningMessage {
	issue_number: string
	body: string
	title: string | undefined
	repo: string | undefined
	command: string
}

// The repository a message's URLs point at: `repo` when named, else the checkout's own.
async function slug_of(repo: string | undefined): Promise<string | undefined> {
	return repo ?? (await git_gh_repo.repo_get_name_with_owner())
}

// The send reads the title from the URL unless the message already names it.
async function values_of(message: PlanningMessage): Promise<CliValues> {
	const slug = await slug_of(message.repo)
	const url =
		slug === undefined ? {} : { 'issue-url': issue_cite.issue_url(slug, message.issue_number) }
	const title = message.title === undefined ? {} : { 'issue-title': message.title }

	return { 'task-type': 'planning', body: message.body, ...url, ...title }
}

// A failed send warns and leaves what the command recorded standing: the plan or the epic is the
// run's record, the message only its announcement.
async function send_planning(message: PlanningMessage): Promise<void> {
	try {
		await telegram_test.send_values(await values_of(message))
	} catch (error) {
		console.error(
			`⚠️  ${message.command} could not send the planning notification: ${String(error)}`,
		)
	}
}

// `--repo` names the repository the URL points at; without it, the checkout's own.
async function send(notice: PlanNotice, next: string): Promise<void> {
	await send_planning({ ...notice, body: body_of(notice, next), command: 'issue:plan' })
}

const issue_plan_notify = { summary_of, next_of, send, send_planning, slug_of }

export type { PlanNotice, PlanningMessage }
export { issue_plan_notify }
