import { agent_provider, type AgentProvider } from '#scripts/agent/agent-provider'
import { git_command } from '#scripts/git/git-command'
import { agent_session_environment } from '#scripts/josh/agent-session-environment'
import { durable_state } from '#scripts/josh/durable-state'
import { process_identity } from '#scripts/josh/process-identity'
import { session_language } from '#scripts/josh/session-language'
import { stamp_file } from '#scripts/josh/stamp-file'
import { json_value } from '#scripts/lib/json-value'
import { run_invocation } from '#scripts/run/carry/run-invocation'
import { z } from 'zod'
import { run_carry_added, type CarryAddition } from './run-carry-added'
import { run_carry_change } from './run-carry-change'
import { run_carry_conversation } from './run-carry-conversation'
import { run_carry_session } from './run-carry-session'

// A `backlogrun` declares a budget — `--max` and `--idle` — and the session
// cut ends the session, so the next one would start from nothing. **The cut is an execution detail of
// the same authorization**, so the budget has to survive it: this record carries it across sessions,
// where there is no epic to read progress back off when the run began from the backlog.
//
// **The unit is the repository, not the working tree.** `run-hold.ts` keys on the work tree's own git
// directory because what it guards is one branch, one index and one diff. What this record guards is
// one *invocation's* budget, and that invocation opens lanes — each a work tree of its own — so the
// key is the common git directory, which every lane of one repository shares.
//
// **The record has no expiry of its own.** A run is bounded by its idle wait, which `backlog:budget`
// counts from when the run last had work; an age counted from `started_at` would end a run that is
// still working or still inside that wait. So a record a run never ended — a crash — stays `standing`
// until a person carries it with `--resume` or discards it with `--end`.
//
// **Whose record it is, is decided by liveness and by a declared hand-off — never by the invocation
// text**. Comparing the `invocation` string alone walks straight through the case that happens most: a
// run dies, a person retypes the same command, and the string matches, so the fresh session would
// inherit the dead run's counters and a `started_at` hours old. Two things decide instead. The record
// names the **long-lived process spending the budget**
// — `owner_pid` with the start time that tells a reused pid apart, the identity pair
// `process-identity.ts` already keeps for every other record — so a second parent asking for a
// record whose owner is still running is refused rather than told it may count into it. And a
// **session cut declares itself**: `--cut` marks the record as handed off, which a crash never
// reaches, so only a cut the run itself took is carried without anyone deciding. Everything else is
// an explicit carry-or-discard: `--resume` adopts the standing record, `--end` discards it.

const CARRY_PREFIX = durable_state.PREFIX.CARRY
const REPOSITORY_DIRECTORY_INDEX = 1
const NO_INCREMENT = 0

// The most session cuts one invocation may take. This bounds `cuts`, which
// only `run:carry --cut` increments — a `backlogrun`'s session hand-off at a child's merge,
// not the `run:cut` phase cuts a lane child takes. Each
// cut drops the context it accumulated but pays a cold preamble to resume, so past a point the
// re-establishment costs more than the accumulation it sheds; six sits well under the ~10 a night of
// work could otherwise take and refuses a run that has begun to churn. `is_at_cut_cap` reads it, and the
// `--cut` count is refused at it rather than incrementing past it — except a headless judgment
// session's hand-back to the driver, which `run_headless.is_cut_capped` exempts.
const MAX_CUTS = 6

const END_COMMAND = 'pnpm josh run:carry --end'
const RESUME_COMMAND = 'pnpm josh run:carry --resume'
const READ_COMMAND = 'pnpm josh run:carry --json'

interface RunCarry {
	scheduler_provider?: AgentProvider | undefined
	// The invocation the person typed — a `backlogrun` one in `run_invocation.rebuild`'s spelling — so
	// a resumed session runs the same command rather than one it inferred. `CLAUDE.md` → "Explicit invocation required" forbids inferring; naming the
	// invocation is what leaves nothing to infer. **It is not the ownership test** — that is
	// `classify_claim` below, for the reason the header gives.
	invocation: string
	started_at: string
	merged: number
	// Issue numbers counted as merges by this invocation. Kept with the count so a restarted
	// run cannot count a child twice if it stopped before writing the merge event.
	merged_issues?: ReadonlyArray<number> | undefined
	filed: number
	cuts: number
	// The consecutive-failure streak. It is the count the stopped-unit guard leans on to notice the
	// environment is at fault, kept in the record so the record is the single source and the epic
	// progress comment is generated from it. **A merge resets it to zero**: three failures
	// in a row stop the run, and a child that merged in between breaks the streak. Read through
	// `apply_change`, never bumped from outside, so the reset stays with the increment.
	failures: number
	// The consecutive-API-outage streak. It is kept apart from `failures`
	// because a child that could not reach the API is not a child that failed: an outage is not counted
	// against the consecutive-failure guard, and this streak is its own environment-broken guard — a run
	// of outages holds launches rather than re-dispatching into a dead API. **A merge or a genuine
	// child failure resets it**, because both prove the API was reachable; only a further outage adds to
	// it.
	outages: number
	// When the last *counted* outage was booked, so a burst of outages from one network event folds into
	// a single streak step rather than several. Read by `run-carry-streak.ts`
	// against its fold window; set only when an outage counts, cleared when the API proves reachable.
	// Optional and `| undefined` for the same disk round-trip reason the owner fields carry.
	last_outage_at?: string | undefined
	// The process spending the budget, as the caller declared it with `--owner`. `run-hold.ts` records
	// a pid it explicitly does not read back, because the process that claims a work tree is the
	// short-lived `josh run:hold` itself; here the owner is the parent loop's own session, which
	// outlives every command it issues, so the pid is what a second parent is refused against. Both
	// halves are optional: a record by a caller that named no owner is simply not provably live.
	//
	// **`| undefined` explicitly, rather than the bare optional `exactOptionalPropertyTypes` prefers.**
	// The record round-trips through `JSON.stringify`, which drops a property whose value is
	// `undefined`, so absent and explicitly-undefined are the *same* record on disk — a type that told
	// them apart would be asserting a distinction nothing here can observe.
	owner_pid?: number | undefined
	owner_session?: string | undefined
	owner_start?: string | undefined
	// The owner conversation's transcript, which outlives a restart of its process
	// (`run-carry-conversation.ts`). Optional for the same reason as the pid.
	owner_transcript?: string | undefined
	// The owner is a session the run launched headless (`run-headless.ts`), so nobody can end the run
	// from it. Kept here, beside the owner it describes, so it outlives the supervisor's own record.
	is_owner_headless?: boolean | undefined
	// Set by `--cut`, and by nothing else. A crash never reaches `--cut`, which is what makes a
	// declared cut the only standing record carried without a person deciding.
	is_handed_off?: boolean | undefined
	// The issues this invocation has already finished, as `--done <N>` recorded them. **It exists
	// because a named-issue invocation must not shrink.** Resuming `backlogrun #1 #2 #3` after #1 merged
	// as `backlogrun #2 #3` would answer `mismatch`, because `classify_claim` compares the invocation
	// character for character. Pinning the string to the opening list and keeping the progress here
	// leaves that comparison, and the single-writer guarantee with it, intact.
	// `merged` cannot serve: it is a count of merges rather than a set of issues, so a child that ended
	// without one — `already-done`, or a park — would shift every remaining position by one.
	done?: ReadonlyArray<number> | undefined
	// Whether this invocation's end-of-run retrospective has already run. It
	// is the state the two run-ending points hold so `run:step` prints the retrospective exactly once:
	// the record is one per invocation and survives every session cut, so a run cannot repeat it after a
	// resume, and `--end` removes the record so it cannot leak into the next invocation. Set by
	// `--retrospective`, and carried across a hand-off like `done`. Optional and `| undefined` for the
	// same disk round-trip reason the owner fields carry.
	retrospective?: boolean | undefined
	// The issues `pnpm josh run:add` put into a named run after it began,
	// kept beside `invocation` so the ownership comparison never sees them. Optional and `| undefined`
	// for the same disk round-trip reason the owner fields carry.
	added?: ReadonlyArray<CarryAddition> | undefined
	// The lane limit `josh lane:limit` set on this live run. It outranks
	// `JOSH_LANE_LIMIT` in `lane_capacity.lane_limit`: a running parent keeps the environment it started
	// with, and the record is the one place both it and a person's shell read. Carried across a hand-off
	// like `done`; optional and `| undefined` for the same disk round-trip reason.
	lane_limit?: number | undefined
	// The limit the run started with, read after `lane_limit` so `lane:limit --reset` restores it rather
	// than the `JOSH_LANE_LIMIT` a shell's `.env` reads now (joshuafolkken/kit#6166).
	launch_limit?: number | undefined
}

// The identity of a process, as `process-identity.ts` keeps it: the pid plus an opaque start-time
// token, so a reissued pid is never mistaken for the process that wrote the record — and the
// transcript of the conversation that process runs, which outlives it (`run-carry-conversation.ts`).
interface CarryOwner {
	session?: string | undefined
	provider?: AgentProvider | undefined
	pid?: number | undefined
	start?: string | undefined
	transcript?: string | undefined
	is_headless?: boolean | undefined
}

// **`resume` is the only one of the four that establishes anything.** The other three are refusals,
// and they are three rather than one because what the reader has to do differs: wait, retype the
// invocation, or decide between carrying and discarding.
type CarryClaim = 'resume' | 'busy' | 'mismatch' | 'standing'

interface CarryClaimRequest {
	invocation: string
	owner: CarryOwner
	// `--resume` rather than `--begin`: the caller has decided to adopt a standing record, which is
	// the carry half of the answer `standing` asks for.
	is_adoption: boolean
}

// Every counter is an increment rather than a total: a run that sent a total would be sending an
// arithmetic it had done in its head, a one-shot judgement a run can walk past.
interface CarryChange {
	merged?: number
	merged_issue?: number
	filed?: number
	cuts?: number
	// One failed child to add to the streak. It is never sent in the same
	// change as `merged` — a child either merged or it did not — and a change that carries `merged`
	// resets the streak regardless of this field.
	failures?: number
	// One API-outage child to add to the outage streak. Never sent with
	// `merged` or `failures` — a child either merged, failed, or could not reach the API — and both of
	// those reset this streak.
	outages?: number
	// One issue number to add to `done`, not a count. It is the one field of a change that names a
	// thing rather than an amount, because what a resumed named-issue run needs is *which* issues are
	// finished.
	done?: number
	// Marks the end-of-run retrospective as run. It only ever sets the flag,
	// never clears it: a retrospective that has run stays run for the rest of the invocation.
	retrospective?: boolean
}

type CarryRead = { kind: 'none' } | { kind: 'carried'; carry: RunCarry } | { kind: 'unreadable' }

const NO_OWNER: CarryOwner = {}

const carry_addition_schema = z.object({ issue: z.number(), is_priority: z.boolean() })

const run_carry_schema = z.object({
	scheduler_provider: agent_provider.PROVIDER_SCHEMA.optional(),
	invocation: z.string(),
	started_at: z.string(),
	merged: z.number(),
	merged_issues: z.array(z.number()).optional(),
	filed: z.number(),
	cuts: z.number(),
	// Defaulted, so a record that lacks the streak parses with a zero streak rather than failing to read.
	failures: z.number().default(0),
	outages: z.number().default(0),
	last_outage_at: z.string().optional(),
	// An absent owner reads as "no owner declared", which is the not-provably-live answer rather than a
	// live one.
	owner_pid: z.number().optional(),
	owner_session: z.string().optional(),
	owner_start: z.string().optional(),
	owner_transcript: z.string().optional(),
	is_owner_headless: z.boolean().optional(),
	is_handed_off: z.boolean().optional(),
	done: z.array(z.number()).optional(),
	retrospective: z.boolean().optional(),
	added: z.array(carry_addition_schema).optional(),
	lane_limit: z.number().int().positive().optional(),
	launch_limit: z.number().int().positive().optional(),
})

function carry_path(git_directory: string): string {
	return durable_state.path(CARRY_PREFIX, git_directory)
}

// The common git directory: `.git` in the main work tree and the same `.git` from inside a lane, so
// one invocation keys alike wherever its commands run.
async function repository_directory(): Promise<string | undefined> {
	const directories = await git_command.git_directories()

	return directories[REPOSITORY_DIRECTORY_INDEX]
}

function parse_carry(raw: string): RunCarry | undefined {
	return json_value.parse_with(raw, run_carry_schema)
}

// **A record that cannot be read is `unreadable`, never `none`** — absent is none; present and
// unparseable is the state a guard must not fall open on. A `started_at` that is not a date is the
// same state: it passes the schema as a string, and every reader of the record measures from it.
function classify(raw: string | undefined): CarryRead {
	if (raw === undefined) return { kind: 'none' }

	const carry = parse_carry(raw)

	if (carry === undefined || Number.isNaN(Date.parse(carry.started_at))) {
		return { kind: 'unreadable' }
	}

	return { kind: 'carried', carry }
}

function read_carry(target: string): CarryRead {
	return classify(stamp_file.read_stamp_text(target))
}

// The identity to record for a pid the caller declared. `read_start` is what makes the pair an
// identity rather than a number; injected in tests so the sandbox branch is exercised without
// changing the machine's process capabilities. The transcript is the calling session's own — the
// declared pid is that session's process.
function owner_of(
	pid: number,
	read: (owner_pid: number) => string | undefined = process_identity.read_start,
	transcript: string | undefined = run_carry_conversation.own_transcript(),
): CarryOwner {
	return { pid, start: read(pid), transcript }
}

// The calling session as owner — the pid the session exports, so no caller spells `$PPID`; with
// none exported, no owner is declared.
function session_owner(): CarryOwner {
	const pid = agent_session_environment.own_session_pid()
	const owner = pid === undefined ? NO_OWNER : owner_of(pid)
	const session = run_carry_session.own()

	return session === undefined ? owner : { ...owner, session }
}

function fresh_carry(invocation: string, owner: CarryOwner, now: Date): RunCarry {
	return {
		...(owner.provider && { scheduler_provider: owner.provider }),
		invocation,
		started_at: now.toISOString(),
		merged: NO_INCREMENT,
		filed: NO_INCREMENT,
		cuts: NO_INCREMENT,
		failures: NO_INCREMENT,
		outages: NO_INCREMENT,
		owner_pid: owner.pid,
		owner_session: owner.session,
		owner_start: owner.start,
		owner_transcript: owner.transcript,
		is_owner_headless: owner.is_headless,
	}
}

// **Create-exclusively, exactly as `run-hold.ts` claims a work tree.** Two sessions that both read
// `none` in the same instant would both be told they had begun a run, and the second one's write
// would erase the first one's ownership — so the write is the ownership assertion and `undefined` is
// losing that race, never an error.
function begin_carry(
	target: string,
	invocation: string,
	owner: CarryOwner = NO_OWNER,
	now: Date = new Date(),
): RunCarry | undefined {
	const carry = fresh_carry(invocation, owner, now)

	return stamp_file.create_stamp(target, carry) ? carry : undefined
}

// Taking over a standing record: the counters and `started_at` are the run's and stay, the owner
// becomes this session, and the hand-off is spent. **`cuts` is not incremented here** — `--cut`
// counts the cut, and a record adopted after a crash crossed no cut at all.
//
// **It creates exclusively, like every other claim here.** Two sessions reading one handed-off record
// would both classify `resume`, and a plain write would tell both of them they had taken it over;
// `undefined` is losing that race. The write window itself is `stamp-file.ts`'s and is unchanged —
// what this closes is the silent second winner.
function adopt_carry(
	target: string,
	carry: RunCarry,
	owner: CarryOwner = NO_OWNER,
): RunCarry | undefined {
	const next_owner = run_carry_session.retain_execution(carry, owner)
	// The run's own fields carry across untouched — the counters, the outage fold timestamp, `done` so the successor does not re-run what the cut session finished,
	// and `retrospective` so a run resumed after a cut does not repeat its retrospective. Only the
	// ownership fields are overridden: the new owner replaces the old — a caller that declared none
	// writes `undefined`, so the previous owner cannot survive — and the declared hand-off is spent.
	const next: RunCarry = {
		...carry,
		scheduler_provider: next_owner.provider,
		owner_pid: next_owner.pid,
		owner_session: owner.session,
		owner_start: next_owner.start,
		owner_transcript: owner.transcript,
		is_owner_headless: next_owner.is_headless,
		is_handed_off: false,
	}

	stamp_file.remove_stamp(target)

	return stamp_file.create_stamp(target, next) ? next : undefined
}

// A live pid with no readable start token is conservatively held rather than replaced. The command
// cannot prove its generation inside that sandbox, but a false `busy` stops for a person while a
// false `standing` can put two parents on one budget. A record with no pid still resolves false.
// A gone process whose conversation is still being continued is live (`run-carry-conversation.ts`);
// a headless owner is never resumed into a new process, so its gone process is a gone owner.
function is_owner_live(
	carry: RunCarry,
	now: Date = new Date(),
	same_process: typeof process_identity.is_same_process = process_identity.is_same_process,
): boolean {
	if (same_process(carry.owner_pid, carry.owner_start) !== false) return true

	return carry.is_owner_headless !== true && run_carry_conversation.is_conversation_live(carry, now)
}

const { is_owned_by } = run_carry_session

// The one case that is not this caller's to touch: the record's owner is still running and it is
// somebody else. **The invocation text is not consulted** — a live owner holds the budget whatever
// either command line says.
function is_foreign_live_owner(carry: RunCarry, owner: CarryOwner): boolean {
	return is_owner_live(carry) && !is_owned_by(carry, owner)
}

// Whether a process other than the caller still holds the record. **By process alone, never by
// conversation**: the wake supervisor inherits the environment of the session that started it, so a
// conversation match would read that live session's record as the supervisor's own. The driver adopts
// the record for the supervisor's process (`run-wake-driver.ts` → `claim_record`), so without this a
// supervisor reads itself as a session at work.
function is_held_by_self(carry: RunCarry, caller: CarryOwner = owner_of(process.pid)): boolean {
	return carry.owner_pid === caller.pid && carry.owner_start === caller.start
}

function is_held_by_another(
	carry: RunCarry,
	is_live: (carry: RunCarry) => boolean = is_owner_live,
): boolean {
	return !is_held_by_self(carry) && is_live(carry)
}

function is_handed_off_to(carry: RunCarry, invocation: string): boolean {
	return carry.is_handed_off === true && carry.invocation === invocation
}

// **The order is the rule, and a declared hand-off comes first.** The cutting process does not always
// die after `--cut`: a `backlogrun` cut from an interactive session never ends its process, and a lane
// child cut before the gate can be woken again by a background task's notification — in both the live
// owner *is* the session that cut, so checking liveness first would answer `busy` forever and no
// successor could take over. Reading the hand-off first hands the record to exactly one successor
// regardless of whether the cutting process is still alive, and it is safe because a hand-off requires
// the explicit `--cut` flag a crash never reaches, so cross-run inheritance cannot arise: a retyped
// command over a crashed record has no hand-off to match. Uniqueness is
// `adopt_carry`'s — it spends `is_handed_off` and rewrites the owner, so the *second* would-be
// successor reads a record no longer handed off, owned by a live foreign process, and is answered
// `busy`. Then: a live foreign owner over a record no cut handed off is refused, a different invocation
// is named as such, and what is left — the same command retyped over a record no cut handed off — is
// `standing`.
function classify_claim(carry: RunCarry, request: CarryClaimRequest): CarryClaim {
	if (is_handed_off_to(carry, request.invocation)) return 'resume'

	if (is_foreign_live_owner(carry, request.owner)) return 'busy'

	if (carry.invocation !== request.invocation) return 'mismatch'

	return request.is_adoption ? 'resume' : 'standing'
}

// **A budget count is refused unless this session is the record's live owner.** Two records reach here that are not this session's to advance: one the
// cutting session handed off but no successor has adopted yet — `is_handed_off` still set, so a stray
// count from the cutting session would spend the hand-off back to `false` and strand the successor —
// and one a successor has already adopted, now owned by a live foreign process, whose budget is that
// successor's. Both keep a single writer: only the owner advances the counters.
// The hand-off is read first because a cut does not change the owner, so the cutting session is still
// its *own* owner between the cut and the adoption, and the foreign check would let it through.
function is_count_refused(carry: RunCarry, owner: CarryOwner): boolean {
	return carry.is_handed_off === true || is_foreign_live_owner(carry, owner)
}

// Whether the invocation has already taken its maximum cuts. Read by the CLI
// before a `--cut` count so a run that has begun to churn is refused another cut rather than paying a
// cold preamble the accumulation it sheds no longer covers.
function is_at_cut_cap(carry: RunCarry): boolean {
	return carry.cuts >= MAX_CUTS
}

function end_carry(target: string): void {
	stamp_file.remove_stamp(target)
}

// Whether the read record marks its retrospective as already run. A read with
// no record — `none` or `unreadable` — is not a run whose retrospective has run, so it answers `false`;
// `run:step` reads it to decide whether the stop position still owes a retrospective.
function retrospective_done_of(read: CarryRead): boolean {
	return read.kind === 'carried' && read.carry.retrospective === true
}

function left_of(carry: RunCarry, declared: ReadonlyArray<number>): ReadonlyArray<number> {
	const done = carry.done ?? []

	return run_carry_added.ordered(declared, carry.added).filter((issue) => !done.includes(issue))
}

// **What the resumed session has to be told, computed rather than stored.** A stored remainder would
// be a second copy of a subtraction the record already determines, free to disagree with it; computed
// here, `--json` answers the successor's one question — which issues are left, in the order they were
// declared — so nothing downstream has to subtract two lists by hand. The issues `run:add` put in are
// folded in by `run_carry_added.ordered`. An invocation that named no issues answers `undefined`, which
// `JSON.stringify` drops, once no issue `run:add` gave it is left: what is left of it then is the pool,
// not an empty list a reader would take for a finished run.
function remaining_of(carry: RunCarry | undefined): ReadonlyArray<number> | undefined {
	if (carry === undefined) return undefined

	const declared = run_invocation.issue_numbers(carry.invocation)
	const left = left_of(carry, declared ?? [])

	return declared === undefined && left.length === 0 ? undefined : left
}

// The finished issues are named rather than counted, because the reader of a `busy` or `standing`
// message about a named-issue run has to know which ones are already merged before deciding anything.
function done_note(carry: RunCarry, words: CarryWords): string {
	const done = carry.done ?? []

	return done.length === 0 ? '' : words.done(done.join(', '))
}

interface CarryWords {
	summary: (carry: RunCarry) => string
	done: (issues: string) => string
}

// The summary per session language. stdout and every refusal keep English; a Telegram body passes the
// session language (`run-stranded.ts`).
const CARRY_WORDS: { en: CarryWords; ja: CarryWords } = {
	en: {
		summary: (carry) =>
			`${carry.invocation} started ${carry.started_at}; ${String(carry.merged)} merged, ${String(carry.filed)} filed, ${String(carry.failures)} failed in a row, ${String(carry.outages)} outage(s) in a row, ${String(carry.cuts)} cut(s) crossed`,
		done: (issues) => `, issues ${issues} done`,
	},
	ja: {
		summary: (carry) =>
			`${carry.invocation}（開始 ${carry.started_at}）: マージ ${String(carry.merged)}、起票 ${String(carry.filed)}、連続失敗 ${String(carry.failures)}、連続障害 ${String(carry.outages)}、通過したカット ${String(carry.cuts)}`,
		done: (issues) => `、完了した Issue ${issues}`,
	},
}

function describe_carry(carry: RunCarry, lang = 'en'): string {
	const words = session_language.is_japanese(lang) ? CARRY_WORDS.ja : CARRY_WORDS.en

	return `${words.summary(carry)}${done_note(carry, words)}`
}

// A record left standing by a run that never reached `--end`. Naming both invocations is the point:
// the reader has to see that the budget in the way belongs to something else before deciding whether
// that run is over.
function mismatch_message(carry: RunCarry, invocation: string): string {
	return `A different invocation is carried here — ${describe_carry(carry)}. This one is \`${invocation}\`. End the standing record with \`${END_COMMAND}\` once you know its run is over, then begin again.`
}

// The owner process is still running, so this budget is being spent by something else right now. The
// message says so rather than offering `--resume`: adopting a live run's record is the two-parents
// case, not a recovery.
function busy_message(carry: RunCarry): string {
	return `A live run holds this budget — ${describe_carry(carry)}, owner pid ${String(carry.owner_pid)} still running. Nothing was established. Wait for that run, or end its record with \`${END_COMMAND}\` once you know it is over.`
}

// The adoption command the standing refusal names.
// It names no `--owner`: the command takes the session's own pid from its environment, so the
// adoption still declares an owner without a `$PPID` expansion a shell guard refuses.
function claim_command(invocation: string): string {
	return `${RESUME_COMMAND} "${invocation}"`
}

// The record's owner is gone and no cut handed it off — the crashed run, and the same command
// retyped over it. Both ways out are named, because which one is right is the reader's to say and
// not this command's to guess.
function standing_message(carry: RunCarry): string {
	return `A run record is standing here that no cut handed off — ${describe_carry(carry)}. Nothing was established. Carry that budget with \`${claim_command(carry.invocation)}\`, or discard it with \`${END_COMMAND}\` and begin again.`
}

// The count refusal reads differently by cause: a record awaiting its successor, or one a successor
// already holds. Both say nothing was counted, so a loop that believed it was advancing a budget stops
// rather than keeping its own tally over a record it does not own.
function count_refused_message(carry: RunCarry): string {
	if (carry.is_handed_off === true) {
		return `This budget was handed off at a cut and is waiting for its successor — ${describe_carry(carry)}. Nothing was counted; the cutting session must not advance a handed-off budget.`
	}

	return `A live run owns this budget — ${describe_carry(carry)}, owner pid ${String(carry.owner_pid)} still running. Nothing was counted; only its owner advances the budget.`
}

// The exclusive create lost: another process established the record between this one's read and its
// write. That is `busy` by definition, and it is said without re-reading a record this caller does
// not own.
function lost_message(): string {
	return `Another process established a run record here first, so nothing was established. Read it with \`${READ_COMMAND}\`.`
}

// A `--resume` against a repository with nothing carried. The reader asked to adopt a budget that is
// not there, so beginning one silently would be this command inventing the answer it exists to give.
function nothing_to_resume_message(): string {
	return `Nothing is carried here, so there is no budget to resume. Begin one with \`pnpm josh run:carry --begin "<invocation>"\`.`
}

function unreadable_message(): string {
	return `A run record is here but could not be read; clear it with \`${END_COMMAND}\` once you know no run is using it.`
}

function unknown_message(): string {
	return 'This repository’s git directory could not be read, so no run record was established.'
}

const run_carry = {
	END_COMMAND,
	MAX_CUTS,
	NO_OWNER,
	RESUME_COMMAND,
	adopt_carry,
	apply_change: run_carry_change.apply_change,
	begin_carry,
	busy_message,
	carry_path,
	claim_command,
	classify,
	classify_claim,
	count_refused_message,
	is_at_cut_cap,
	describe_carry,
	end_carry,
	mismatch_message,
	fresh_carry,
	is_count_refused,
	is_foreign_live_owner,
	is_held_by_another,
	is_held_by_self,
	is_owner_live,
	lost_message,
	nothing_to_resume_message,
	owner_of,
	parse_carry,
	read_carry,
	remaining_of,
	repository_directory,
	retrospective_done_of,
	session_owner,
	standing_message,
	unknown_message,
	unreadable_message,
}

export type { CarryChange, CarryClaim, CarryClaimRequest, CarryOwner, CarryRead, RunCarry }
export { run_carry }
