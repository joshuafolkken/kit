import { gh_spawn } from '#scripts/gh/gh-spawn'
import type { HumanStopKey } from '#scripts/issue/issue-human-stops'
import { timed_fetch } from '#scripts/lib/timed-fetch'
import { token_shape } from '#scripts/lib/token-shape'
import { issue_citation } from '#scripts/rules/issue-citation'
import { z } from 'zod'
import { confirmation_ledger } from './confirmation-ledger'
import { confirmation_options, type ConfirmationOptions } from './confirmation-options'
import { notify_opt_in } from './notify-opt-in'

const TELEGRAM_API_BASE = 'https://api.telegram.org'
// `sendMessage` refuses a text longer than this.
const TELEGRAM_TEXT_LIMIT = 4096
const BODY_TRUNCATION_MARK = '\n...'
const TRAILING_HIGH_SURROGATE = /[\uD800-\uDBFF]$/u
// `sendMessage` accepts at most this many entities.
const TELEGRAM_ENTITY_LIMIT = 100

interface TelegramEntity {
	length: number
	offset: number
	type: 'text_link'
	url: string
}

interface TelegramPayload {
	chat_id: string
	entities?: Array<TelegramEntity>
	link_preview_options: { is_disabled: boolean }
	text: string
}

const telegram_environment_schema = z.object({
	telegram_bot_token: z.string().min(1, { error: 'TELEGRAM_BOT_TOKEN is required' }),
	telegram_chat_id: z.string().min(1, { error: 'TELEGRAM_CHAT_ID is required' }),
})

// **`warning` is not `failure`**. It names a run that finished and merged,
// alongside something that did not work — a post-merge cleanup step that could not complete is one.
// Sending `failure` (❌) there would say the merge failed, which is false and is
// the more expensive lie of the two; sending `completion` (✅) twice says nothing went wrong, which
// is the silence this type exists to end.
// **`idle` is not `warning`**. `warning` names a run that *finished* and
// merged alongside something that did not work; an idle run is alive and has not finished — it has
// nothing left to dispatch and no child running, so what remains waits on a person. The 💤 icon says
// exactly that: not done, not broken, just waiting for a hand.
// **`stranded` is not `idle`**. An idle run still has a driver watching the
// backlog; a stranded one has none. The session that cut the budget handed it off and died, no
// successor claimed it, and no supervisor is watching, so nothing can take the next step at all. The
// 🚨 icon says a run needs a hand to keep running at all.
type TelegramTaskType =
	| 'planning'
	| 'completion'
	| 'failure'
	| 'warning'
	| 'kickoff_retry'
	| 'confirmation'
	| 'idle'
	| 'shortfall'
	| 'stranded'
	| 'progress'
	| 'decision'
	| 'parked'

interface TelegramSendInput {
	task_type: TelegramTaskType
	repo_name: string | undefined
	// The `owner/repo` a same-repo `#N` links against, for a caller whose header shows the short name;
	// without it the links read `repo_name`.
	repo_slug?: string | undefined
	issue_title: string | undefined
	body: string | undefined
	// A confirmation's recommended choice and the others — set beside the body rather than inside it
	// so a body cut to the length limit never takes the choices with it.
	choices?: string | undefined
	// A confirmation's registered reason and Issue, for `confirmation-ledger.ts`.
	reason?: HumanStopKey | undefined
	issue?: string | undefined
	issue_url: string | undefined
	pr_url: string | undefined
}

interface TelegramConfig {
	bot_token: string
	chat_id: string
}

interface TaskDefinition {
	icon: string
	label: string
}

const TASK_DEFINITIONS: Record<TelegramTaskType, TaskDefinition> = {
	planning: { icon: '📋', label: 'Planning' },
	completion: { icon: '✅', label: 'Completion' },
	failure: { icon: '❌', label: 'Failure' },
	warning: { icon: '⚠️', label: 'Completed with a warning' },
	kickoff_retry: { icon: '🔄', label: 'Kickoff retry' },
	confirmation: { icon: '⏸️', label: 'Confirmation required' },
	idle: { icon: '💤', label: 'Backlog run idle — nothing left to dispatch' },
	shortfall: { icon: '💺', label: 'Lanes free — no issue ready to start' },
	stranded: { icon: '🚨', label: 'Run stranded — nobody is driving it' },
	progress: { icon: '📊', label: 'Progress' },
	decision: { icon: '🤖', label: 'Decided by the run — override with a later decision comment' },
	parked: { icon: '🙋', label: 'Parked issues waiting on a person' },
}

const NOTIFY_SWITCH_KEY = 'JOSH_NOTIFY'
const NOTIFY_OFF_VALUE = 'off'
const NOT_CONFIGURED_PREFIX = 'Telegram is not configured'
const SEND_FAILED_PREFIX = 'Telegram notification failed'
const REDACTED = '<redacted>'
const UNKNOWN_ERROR_TEXT = 'unknown error'

function parse_environment_string(value: string | undefined): string {
	return value?.trim() ?? ''
}

// Not `git_gh_helpers.get_error_message_with_stderr`, which the two nearest callers use: that one
// appends the `stderr` an execa-shaped error carries, and nothing in this module runs a subprocess —
// so it would pull a subprocess concern into an HTTP one and degrade to exactly this line anyway.
// **The `cause` is read, not only the message.** A `fetch` rejection's own message is the bare string
// `fetch failed`; what says whether this was DNS, a refused connection or a timeout lives one level
// down. Reporting the top line alone would exit non-zero with nothing a reader can act on.
// Redaction runs over the joined text, so the deeper line is covered exactly as the top one is.
function join_cause(error: Error): string {
	const { cause } = error

	if (!(cause instanceof Error) || cause.message.length === 0) return error.message

	return `${error.message}: ${cause.message}`
}

// A non-`Error` throw is stated rather than stringified: `String({})` is `[object Object]`, which
// tells a reader nothing and is what `typescript:S6551` flags.
function describe_non_error(error: unknown): string {
	return typeof error === 'string' ? error : UNKNOWN_ERROR_TEXT
}

function describe_error(error: unknown): string {
	if (error instanceof Error) return join_cause(error)

	return describe_non_error(error)
}

// **The message alone, for an error this module built itself.** What `send` throws already carries
// the joined cause inside its own message, and its `cause` is a redacted copy of that same text — so
// walking the chain again here printed the whole reason twice on one line.
function describe_symptom(error: unknown): string {
	return error instanceof Error ? error.message : describe_non_error(error)
}

// The request URL carries the bot token in its own path, so an error raised anywhere near the
// request can carry a credential into a log. Both values are taken out of the text before it leaves
// this module, so no caller has to remember to do it.
function redact_credentials(text: string, config: TelegramConfig): string {
	return text.split(config.bot_token).join(REDACTED).split(config.chat_id).join(REDACTED)
}

// **Missing credentials are a failure, not a skip**: a run with no credentials that returned quietly
// would be indistinguishable from one whose notification arrived. `josh notify` and `josh followup`
// load `.env` only optionally, so this is where the noise has to come from.
//
// The message names the variables and never their values — the schema's own messages are the
// variable names, so nothing read out of the environment reaches it.
function load_config(): TelegramConfig {
	const result = telegram_environment_schema.safeParse({
		telegram_bot_token: parse_environment_string(process.env['TELEGRAM_BOT_TOKEN']),
		telegram_chat_id: parse_environment_string(process.env['TELEGRAM_CHAT_ID']),
	})

	if (!result.success) {
		const error_list = result.error.issues.map((issue) => issue.message).join(', ')

		throw new Error(`${NOT_CONFIGURED_PREFIX}: ${error_list}`)
	}

	return { bot_token: result.data.telegram_bot_token, chat_id: result.data.telegram_chat_id }
}

// **An explicit opt-out is not a missing credential**: a consumer who never means to use Telegram
// says so, rather than seeing the missing-credential failure on every stop. Only the stated value
// `off` disables the send: an unset or mistyped switch still falls through to `load_config`, so a
// forgotten setup stays a loud failure.
function is_notify_disabled(): boolean {
	return parse_environment_string(process.env[NOTIFY_SWITCH_KEY]).toLowerCase() === NOTIFY_OFF_VALUE
}

// The line a skipped send prints, or `undefined` for a send that goes out. The blanket opt-out wins
// over the per-type opt-in, so `off` stays the one switch that silences everything.
function skip_line(task_type: TelegramTaskType): string | undefined {
	if (is_notify_disabled()) {
		return `🔕 Telegram notifications are disabled (${NOTIFY_SWITCH_KEY}=${NOTIFY_OFF_VALUE}).`
	}

	return notify_opt_in.is_skipped(task_type) ? notify_opt_in.skip_line(task_type) : undefined
}

function build_header(task_type: TelegramTaskType, repo_name: string | undefined): string {
	const { icon, label } = TASK_DEFINITIONS[task_type]
	if (repo_name === undefined || repo_name.length === 0) return `${icon} ${label}`

	return `${icon} ${repo_name}: ${label}`
}

function push_if_present(target: Array<string>, value: string | undefined): void {
	if (value !== undefined && value.length > 0) target.push(value)
}

function build_title_block(input: TelegramSendInput): string {
	const lines: Array<string> = [build_header(input.task_type, input.repo_name)]

	push_if_present(lines, input.issue_title)

	return lines.join('\n')
}

function append_url(parts: Array<string>, label: string, value: string | undefined): void {
	if (value !== undefined && value.length > 0) parts.push(`${label}: ${value}`)
}

function build_url_parts(input: TelegramSendInput): Array<string> {
	const parts: Array<string> = []

	append_url(parts, 'Issue', input.issue_url)
	append_url(parts, 'PR', input.pr_url)

	return parts
}

function build_blocks(input: TelegramSendInput): Array<string> {
	const blocks: Array<string> = [build_title_block(input)]

	push_if_present(blocks, input.body)
	push_if_present(blocks, input.choices)
	blocks.push(...build_url_parts(input))

	return blocks
}

function join_blocks(input: TelegramSendInput): string {
	return build_blocks(input).join('\n\n')
}

// A cut between the two halves of a surrogate pair leaves a lone surrogate, which is not valid
// UTF-8 once encoded, so the half is dropped with the rest of the tail.
function head_of(body: string, kept: number): string {
	const head = body.slice(0, kept)

	return TRAILING_HIGH_SURROGATE.test(head) ? head.slice(0, -1) : head
}

// **The body is cut to fit Telegram's length limit, keeping its head**: a text past the limit is
// refused with `400 Bad Request` and reaches nobody. A caller puts the cause first, so the tail is
// what is dropped, and the header and the URLs around the body survive.
function build_text(input: TelegramSendInput): string {
	const text = join_blocks(input)
	const overflow = text.length - TELEGRAM_TEXT_LIMIT
	if (overflow <= 0 || input.body === undefined) return text
	const kept = Math.max(0, input.body.length - overflow - BODY_TRUNCATION_MARK.length)

	return join_blocks({ ...input, body: `${head_of(input.body, kept)}${BODY_TRUNCATION_MARK}` })
}

// The text to send, refused when it holds a credential: the whole text is read, before the cut could
// leave a head no shape matches.
function outbound_text(input: TelegramSendInput): string {
	token_shape.refuse(join_blocks(input), 'The Telegram message')

	return build_text(input)
}

// **Each bare `#N` becomes a tappable link without leaving plain text**: a `text_link` entity covers
// it, read off the final, already-cut text so no span runs past its end. A `parse_mode` would have to
// escape every string a caller hands this path, and a cut could split a tag. With no `owner/repo` to
// link a same-repo `#N` against, the text goes out with no entities, as before.
function link_entities(text: string, repo_name: string | undefined): Array<TelegramEntity> {
	if (repo_name === undefined || !issue_citation.is_owner_repo(repo_name)) return []

	return issue_citation
		.link_spans(text, repo_name)
		.slice(0, TELEGRAM_ENTITY_LIMIT)
		.map((span) => ({
			type: 'text_link',
			offset: span.start,
			length: span.end - span.start,
			url: span.url,
		}))
}

// The `sendMessage` body. The link preview is always off: the card would repeat the issue title the
// header already carries, and one rule beats one per link kind.
function message_payload(
	chat_id: string,
	text: string,
	repo_name: string | undefined,
): TelegramPayload {
	const entities = link_entities(text, repo_name)
	const payload: TelegramPayload = { chat_id, text, link_preview_options: { is_disabled: true } }
	if (entities.length > 0) payload.entities = entities

	return payload
}

async function post_message(
	config: TelegramConfig,
	text: string,
	repo_name: string | undefined,
): Promise<void> {
	const url = `${TELEGRAM_API_BASE}/bot${config.bot_token}/sendMessage`
	const response = await timed_fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(message_payload(config.chat_id, text, repo_name)),
	})

	if (!response.ok) {
		throw new Error(`Telegram API error: ${String(response.status)} ${response.statusText}`)
	}
}

// **The cause is re-wrapped rather than passed through**. The chain is kept,
// because a symptom error that drops its cause loses where the failure came from — but the original
// is the one object on this path nothing has redacted, and `git_error.handle` prints a cause's own
// message straight to the console. Both layers therefore carry the same already-redacted text.
function build_send_failure(error: unknown, config: TelegramConfig): Error {
	const reason = redact_credentials(describe_error(error), config)

	return new Error(`${SEND_FAILED_PREFIX}: ${reason}`, { cause: new Error(reason) })
}

// Records a confirmation, then answers whether the send goes out, printing the skip line when not.
async function is_going_out(input: TelegramSendInput): Promise<boolean> {
	await confirmation_ledger.record_sent(input)
	const skipped = skip_line(input.task_type)
	if (skipped === undefined) return true

	console.info(skipped)

	return false
}

// **The strict form.** A caller whose whole job is the notification has nothing left to report when
// this fails, so it throws and `pnpm josh notify` exits non-zero — a warning and exit 0 would make a
// message that reached nobody look exactly like one that arrived.
//
// The failure it throws carries a `cause`, and that cause is redacted too — see `build_send_failure`.
//
// The opt-out and the per-type opt-in are checked here, before `load_config`, so every caller — the
// tolerant form included — skips the same way and none has to repeat the check.
// A confirmation is recorded before them, so one that reached nobody is still counted.
async function send(input: TelegramSendInput): Promise<void> {
	if (!(await is_going_out(input))) return

	const config = load_config()
	const text = outbound_text(input)

	try {
		await post_message(config, text, input.repo_slug ?? input.repo_name)
	} catch (error) {
		throw build_send_failure(error, config)
	}

	console.info('📱 Telegram notification sent.')
}

// **The tolerant form**, for a caller whose job is something other than the notification.
// `followup` sends the completion message beside the merge, and a gateway timeout at
// Telegram is not a reason to leave a reviewed, green pull request unmerged. So the failure is
// reported and the run carries on.
//
// **Reported under `❗` on stderr, in its own block, with the caller's own recovery line** — the bar
// for a step that failed and was not allowed to end the run. A `⚠️` is what every routine notice
// prints, so the failure would be buried under one.
//
// `recovery` is the caller's because only the caller knows one. It is `string | undefined` and not
// optional for the reason `CleanupStep.recovery` is: a caller with no command that finishes the job
// has to say so rather than leave the field off, and naming a command that would not work sends the
// reader somewhere useless.
//
// **Not routed through `git_followup_cleanup`**, which is that Issue's mechanism: it guards the
// steps a merge has already earned and says "failed after the merge" in its own wording, while this
// send never happens *after* the merge. Borrowing it would print a sentence that is not true.
function report_send_failure(error: unknown, recovery: string | undefined): void {
	console.error('')
	console.error(`❗ ${describe_symptom(error)}`)
	console.error('   Nobody was notified, and the run carried on.')

	if (recovery !== undefined) console.error(`   Recovery: ${recovery}`)

	console.error('')
}

async function send_or_report(
	input: TelegramSendInput,
	recovery: string | undefined,
): Promise<boolean> {
	try {
		await send(input)

		return true
	} catch (error) {
		report_send_failure(error, recovery)

		return false
	}
}

// Long enough that a stalled `gh` never holds a warning back, short enough that the message still
// names the repository it is about.
const REPO_LOOKUP_TIMEOUT_MS = 5000

interface WarningInput {
	issue_title: string
	body: string
	recovery: string
}

/**
 * Warn that something an unattended run depended on did not work.
 *
 * **One function rather than one per caller**. Every warning fills in the
 * same four fields the same way — the task type, the repository looked up under the same bound, and
 * two urls that are never known here — so a second caller composing its own would be free to drift
 * on the one field that is not obvious: a repository lookup with no timeout hangs the warning behind
 * the failure it is reporting.
 */
async function warn(input: WarningInput): Promise<boolean> {
	return await send_or_report(
		{
			task_type: 'warning',
			repo_name: gh_spawn.get_repo_name_with_owner_within(REPO_LOOKUP_TIMEOUT_MS),
			issue_title: input.issue_title,
			body: input.body,
			issue_url: undefined,
			pr_url: undefined,
		},
		input.recovery,
	)
}

interface ConfirmInput extends ConfirmationOptions {
	reason: HumanStopKey
	issue?: string | undefined
	issue_title: string
	body: string
	recovery: string
}

/**
 * Push the ⏸️ confirmation type — a state change an unattended run made that a person now has to act
 * on, a `backlogrun` that stopped needing a decision being the one this was written for.
 *
 * **One function rather than one per caller, for `warn`'s reason exactly**: the repository lookup
 * under a timeout is the field a second caller composing the four itself would drift on, and a lookup
 * with no bound hangs the confirmation behind the very stop it is announcing. The tolerant `send_or_report`
 * is used, not the strict `send`: the run is ending either way, so a gateway timeout at Telegram must
 * not turn a stop into a crash — the pull path (`pnpm josh run:wake --list`) is the fallback the
 * `recovery` line names.
 */
async function confirm(input: ConfirmInput): Promise<boolean> {
	return await send_or_report(
		{
			task_type: 'confirmation',
			repo_name: gh_spawn.get_repo_name_with_owner_within(REPO_LOOKUP_TIMEOUT_MS),
			issue_title: input.issue_title,
			body: input.body,
			choices: confirmation_options.block(input),
			reason: input.reason,
			issue: input.issue,
			issue_url: undefined,
			pr_url: undefined,
		},
		input.recovery,
	)
}

interface HeadlineInput {
	body: string
	recovery: string
}

// The shape every headline type shares: the repository looked up under the shared bound, no title or
// links — the header label names what this is — and the tolerant `send_or_report`.
async function headline(task_type: TelegramTaskType, input: HeadlineInput): Promise<boolean> {
	return await send_or_report(
		{
			task_type,
			repo_name: gh_spawn.get_repo_name_with_owner_within(REPO_LOOKUP_TIMEOUT_MS),
			issue_title: undefined,
			body: input.body,
			issue_url: undefined,
			pr_url: undefined,
		},
		input.recovery,
	)
}

/**
 * Push the 💤 idle type — a backlog run with no child running and nothing left to dispatch.
 * Off-screen is the whole point: what is left waits on a person, and the
 * terminal shows that only to someone already watching.
 *
 * **`warn`'s shape exactly** — the repository looked up under the shared bound, the tolerant
 * `send_or_report` so a gateway timeout at Telegram never fails the loop that is only reporting, and
 * the caller's own `recovery` line. No `issue_title`: the header label already names what this is, and
 * the body carries what is waiting, so a title line would only repeat the header.
 */
async function idle(input: HeadlineInput): Promise<boolean> {
	return await headline('idle', input)
}

/**
 * Push the 💺 shortfall type — a backlog run with a child still running and a lane free, because no
 * issue is ready to start (joshuafolkken/kit#8332). `idle`'s shape exactly; `idle` is the same
 * shortfall once no child is left running.
 */
async function shortfall(input: HeadlineInput): Promise<boolean> {
	return await headline('shortfall', input)
}

interface StrandedInput {
	body: string
	recovery: string
}

/**
 * Push the 🚨 stranded type — a run whose driver is gone and which nothing can advance.
 * Off-screen is the whole point, as it is for `idle`: the state is
 * invisible on the terminal because the session that would show it has died, so the person hears about
 * it where they are not watching, rather than by asking.
 *
 * **`idle`'s shape exactly** — the repository looked up under the shared bound, the tolerant
 * `send_or_report` so a Telegram timeout never fails the detector that is only reporting, and the
 * caller's own `recovery` line naming the command that hands the run to a fresh supervisor. No
 * `issue_title`: the header label already names what this is.
 */
async function stranded(input: StrandedInput): Promise<boolean> {
	return await headline('stranded', input)
}

/**
 * Push the 📊 progress type — one `run:board` frame a person asked to receive periodically off-screen
 * with `run:board --every`. Never a heartbeat: nothing sends it unasked.
 *
 * **`stranded`'s shape exactly**, with the board's own one-frame answer as the recovery — a frame lost
 * to a Telegram timeout is read again by asking for it.
 */
async function progress(body: string): Promise<boolean> {
	return await headline('progress', { body, recovery: 'pnpm josh run:board --chat' })
}

/**
 * Push the 🤖 decision type — a park with no recommendation the drive decided itself
 * (joshuafolkken/kit#7077). Information after the fact, never a `confirmation`: the run has moved on,
 * and a person overrides it with a later decision comment on the issue.
 */
async function decided(input: HeadlineInput): Promise<boolean> {
	return await headline('decision', input)
}

// `headline` is shared for a type with no wrapper of its own: 🙋 `parked`, the parks the idle sweep could
// not decide (`backlog-drive-park-sweep.ts`, joshuafolkken/kit#9485).
const telegram_notify = {
	confirm,
	decided,
	headline,
	idle,
	progress,
	send,
	send_or_report,
	shortfall,
	stranded,
	warn,
}

export {
	telegram_notify,
	build_text,
	message_payload,
	TASK_DEFINITIONS,
	telegram_environment_schema,
}
export type { ConfirmInput, TelegramSendInput, TelegramTaskType }
