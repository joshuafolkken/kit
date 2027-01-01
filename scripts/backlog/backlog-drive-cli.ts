#!/usr/bin/env tsx
import { setTimeout as sleep } from 'node:timers/promises'
import { auto_ok_judge_read, type JudgedCache } from '#scripts/auto-ok/auto-ok-judge-read'
import { issue_cite } from '#scripts/issue/issue-cite'
import { hook_decision } from '#scripts/josh/hook-decision'
import { lane_await, type AwaitState } from '#scripts/lane/lane-await'
import { lane_launch_cli } from '#scripts/lane/lane-launch-cli'
import { lane_registry, type LaneInfo } from '#scripts/lane/lane-registry'
import { lane_sampler } from '#scripts/lane/lane-sampler'
import { cli_entry } from '#scripts/lib/cli-entry'
import { error_text } from '#scripts/lib/error-message'
import { json_value } from '#scripts/lib/json-value'
import { stdout_on_stderr } from '#scripts/lib/stdout-on-stderr'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { z } from 'zod'
import { backlog_budget } from './backlog-budget'
import {
	backlog_drive,
	type DriveEnd,
	type DriveState,
	type LoopConfig,
	type LoopPorts,
	type OfferRead,
} from './backlog-drive'
import { backlog_drive_adopt } from './backlog-drive-adopt'
import { backlog_drive_args, type DriveContext } from './backlog-drive-args'
import { backlog_drive_carried } from './backlog-drive-carried'
import { backlog_drive_collect } from './backlog-drive-collect'
import { backlog_drive_finish } from './backlog-drive-finish'
import { backlog_drive_hold, type HoldRecorder } from './backlog-drive-hold'
import { backlog_drive_launch } from './backlog-drive-launch'
import { backlog_drive_listing } from './backlog-drive-listing'
import { backlog_drive_memory } from './backlog-drive-memory'
import { backlog_drive_named } from './backlog-drive-named'
import { backlog_drive_named_offer } from './backlog-drive-named-offer'
import { backlog_drive_offer_argv } from './backlog-drive-offer-argv'
import { backlog_drive_owner } from './backlog-drive-owner'
import { backlog_drive_prime } from './backlog-drive-prime'
import { backlog_drive_rate } from './backlog-drive-rate'
import { backlog_drive_rate_limit } from './backlog-drive-rate-limit'
import { backlog_drive_record } from './backlog-drive-record'
import { backlog_drive_reporters } from './backlog-drive-reporters'
import { backlog_drive_restore, type LeftOut } from './backlog-drive-restore'
import { backlog_drive_retrospective } from './backlog-drive-retrospective'
import { backlog_drive_retrospective_unit } from './backlog-drive-retrospective-unit'
import { backlog_drive_seats } from './backlog-drive-seats'
import { backlog_drive_sync_held } from './backlog-drive-sync-held'
import { backlog_drive_tick, type RunningCheck } from './backlog-drive-tick'
import { backlog_listing_trace } from './backlog-listing-trace'
import { backlog_offer_cli } from './backlog-offer-cli'
import { backlog_ready } from './backlog-ready'

// `josh backlog:drive` — the backlogrun parent's loop as one resident wait.
// The parent issues it once, in the background, and is woken only when it exits — with a token the model
// has to read. The loop itself is `backlog-drive.ts`; this file is its ports onto the commands it reuses.
//
// **The contract is the composites': stdout carries the hand-back on its first line** — the reason, then
// the token and child where a command printed one (`merge over #2493`, `launch #2500`, `watch`, `stop`,
// `window`) — and a second line `resume: <flags>` the parent passes back to continue from exactly here.
// The explanations the reused commands print, and the drive's own logs, go to stderr.

const ARGV_OFFSET = 2
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const POLL_MS = 5000
const FIRST_LINE = 0

// The `--json` object `backlog:offer` prints, keyed under its `JSON_KEY`.
const offer_read_schema = z.object({
	verdict: z.string(),
	issues: z.array(z.string()),
	retries: z.number(),
	answer: z.string().optional(),
	cause: z.string().optional(),
	waiting: z.array(z.number()).optional(),
	not_before_ms: z.number().optional(),
	idle_until_ms: z.number().optional(),
	is_judgment_owed: z.boolean().optional(),
	reason: z.string().optional(),
	is_finish: z.boolean().optional(),
})
const offer_schema = z.object({ [backlog_offer_cli.JSON_KEY]: offer_read_schema })

function to_offer(out: string): OfferRead | undefined {
	return json_value.parse_with(out, offer_schema)?.[backlog_offer_cli.JSON_KEY]
}

async function read_offer(
	state: DriveState,
	context: DriveContext,
): Promise<OfferRead | undefined> {
	const carry = await backlog_drive_owner.assert_current(context.owner)
	const { offer: named, pool } = await backlog_drive_named_offer.read(carry, state, context)
	// joshuafolkken/kit#6563: the open offer's read waits out a dry core allowance.
	const answered = named ?? (await backlog_drive_rate_limit.held(state))
	if (answered !== undefined) return answered

	const argv = backlog_drive_offer_argv.offer_argv(pool, carry, context.forwarded)
	const result = await backlog_drive_rate.offer_run(argv)

	const offer = result.code === SUCCESS_EXIT_CODE ? to_offer(result.out) : undefined

	return offer === undefined
		? undefined
		: { ...offer, is_retrospective_owed: backlog_drive_retrospective.is_owed(carry) }
}

// A non-zero `run:merge` prints its token first only for a hand-off (`busy`, `stop`, `retry`); any
// other first line — pnpm's `[ELIFECYCLE]` note after a crash — reads as no token, never a collection.
function merge_token(out: string, code: number): string {
	const token = out.split('\n', FIRST_LINE + 1)[FIRST_LINE] ?? ''

	if (code === SUCCESS_EXIT_CODE || backlog_drive.HANDOFF_TOKENS.has(token)) return token

	return ''
}

// `lane:await`'s re-confirmed check, one state per child. A child already gone when the loop starts —
// a restart after it ended — is read as having appeared, so it is collected after the re-confirm window
// rather than waited on until the never-appeared timeout. One that never appeared is collected too:
// `run:merge` reads its state rather than this loop guessing.
// `is_running` answers from the tick's process snapshot (`backlog_drive_tick`).
function finished_checker(
	seeded: ReadonlySet<string>,
	is_running: RunningCheck,
): (issue: string) => boolean {
	const states = new Map<string, AwaitState>()
	const config = {
		is_running,
		is_shipped: lane_await.is_shipped_default,
		reconfirm_ms: lane_await.RECONFIRM_MS,
		never_appeared_timeout_ms: lane_await.NEVER_APPEARED_TIMEOUT_MS,
	}

	return (issue: string): boolean => {
		const state = states.get(issue) ?? {
			appeared: seeded.has(issue),
			disappeared_at: undefined,
			first_polled_at: undefined,
		}

		states.set(issue, state)

		try {
			return lane_await.check_issue(issue, state, Date.now(), config) !== undefined
		} catch {
			return true
		}
	}
}

async function open_lanes(): Promise<ReadonlyArray<LaneInfo>> {
	const lanes = await lane_registry.list_lanes()

	return lanes.filter((lane) => !lane.is_stranded)
}

function end_line(end: DriveEnd): string {
	const token = end.token === undefined || end.token === end.reason ? [] : [end.token]
	const issue = end.issue === undefined ? [] : [issue_cite.plain_for('program', end.issue)]
	const base = [end.reason, ...token, ...issue].join(' ')

	return end.detail === undefined ? base : `${base} ${end.detail}`
}

// The count of open issues owing an `auto-ok` judgement, over a cache kept for the process so a watch
// minute reads the comments only of the issues that moved (`auto-ok-judge-read.ts`).
function judgement_reader(): () => Promise<number> {
	const cache: JudgedCache = new Map()

	return async () => {
		const owed = await auto_ok_judge_read.owed(cache)

		return owed?.length ?? 0
	}
}

// What a launch is weighed against: the free lanes, a kept lane, and the memory for one more — and
// whether a free lane has a new `auto-ok` issue to ask about.
function room_ports(): Pick<
	LoopPorts,
	'free_lanes' | 'has_lane' | 'limit_room' | 'memory_held' | 'listing_changed'
> {
	return {
		free_lanes: backlog_ready.drive_free_lane_count,
		listing_changed: backlog_drive_listing.watcher(backlog_listing_trace.drive),
		limit_room: backlog_ready.drive_limit_room,
		has_lane: backlog_drive_seats.has_kept_lane,
		memory_held: backlog_drive_memory.gauge(),
	}
}

// The children's ports. An adopted lane was dispatched like a seeded one, so a child already gone is
// collected rather than waited on until the never-appeared timeout.
function child_ports(
	seeded: ReadonlyArray<string>,
	owner: string,
	is_running: RunningCheck,
): Pick<LoopPorts, 'adoptable' | 'is_finished' | 'launch' | 'merge'> {
	const known = new Set(seeded)

	return {
		is_finished: finished_checker(known, is_running),
		launch: async (issue) => await backlog_drive_launch.launch(issue, owner),
		merge: async (issue) => await backlog_drive_collect.merge(issue, owner),
		adoptable: async (in_flight) => {
			const adopting = await backlog_drive_adopt.adoptable(in_flight)

			for (const issue of adopting) known.add(issue)

			return adopting
		},
	}
}

async function offer_for(state: DriveState, context: DriveContext): Promise<OfferRead | undefined> {
	const read = await read_offer(state, context)

	lane_launch_cli.keep_pending(read?.verdict === 'run' ? read.issues : [])

	return read
}

function ports_of(
	context: DriveContext,
	seeded: ReadonlyArray<string>,
	last: { state: DriveState },
	holds: HoldRecorder,
): LoopPorts {
	const tick = backlog_drive_tick.tick_share()

	return {
		...child_ports(seeded, context.owner, tick.is_running),
		begin_tick: tick.begin_tick,
		offer: holds.answering(async (state) => await offer_for(state, context)),
		...room_ports(),
		...backlog_drive_sync_held.production_ports(),
		judgement_owed: judgement_reader(),
		...backlog_drive_reporters.reporters(holds),
		now: () => new Date(),
		sleep,
		...backlog_drive_record.record_ports(tick.read),
		finish: backlog_drive_finish.finish,
		retrospective: async () => await backlog_drive_retrospective_unit.run(context.owner),
		on_state: (state) => {
			last.state = state
		},
	}
}

// The lanes still in flight, and the children this run withdrew: a withdrawal while the drive was
// handed back is never collected by this invocation, so its exclusion is read from the stream
// (joshuafolkken/kit#4365). The sample waits are read back the same way (joshuafolkken/kit#6503).
interface Seeded {
	lanes: ReadonlyArray<string>
	left_out: LeftOut
}

async function seeded_lanes(context: DriveContext): Promise<Seeded | undefined> {
	const carry = await backlog_drive_record.read_record()

	if (carry === undefined) return undefined

	const events = await run_event_stream_emit.current_events()

	await backlog_drive_named.reconcile(carry, events, context.owner)

	const open = await open_lanes()
	const lanes = [...new Set([...open.map((lane) => lane.issue), ...context.awaited])]
	const carried = await backlog_drive_carried.carried(open)
	const dispatched = await backlog_drive_carried.adopt_owned(carry, carried, context.is_only)

	return {
		lanes: backlog_drive_restore.restore(lanes, events, carry.merged_issues ?? [], dispatched),
		left_out: backlog_drive_restore.left_out(events, context.exclude),
	}
}

// The interval between two asks is `backlog:budget`'s own, so the driver keeps the one its reason prints.
function loop_config(window_ms: number | undefined): LoopConfig {
	return {
		poll_ms: POLL_MS,
		offer_ms: backlog_budget.OFFER_INTERVAL_MS,
		idle_offer_ms: backlog_budget.IDLE_OFFER_INTERVAL_MS,
		check_ms: backlog_budget.LISTING_CHECK_INTERVAL_MS,
		window_ms,
	}
}

// The hand-back and the resume line — the only lines a finished drive leaves on stdout.
function report_end(end: DriveEnd, state: DriveState, context: DriveContext): void {
	console.info(end_line(end))
	console.info(backlog_drive_args.resume_line(state, context))
}

function seeded_state(seeded: Seeded, context: DriveContext): DriveState {
	const fresh = backlog_drive.initial_state(
		seeded.lanes,
		context.active ?? new Date().toISOString(),
	)
	const initial =
		context.stopped === undefined ? fresh : backlog_drive.merge_stopped(context.stopped, fresh)

	initial.is_triage_owed = context.is_triage_owed
	initial.triage_pid = context.triage_pid
	initial.triage_start = context.triage_start

	return { ...initial, ...seeded.left_out }
}

interface Handback {
	end: DriveEnd
	state: DriveState
}

// The drive up to its hand-back, the ledger's hold included — the lanes now wait on a session.
async function drive_to_end(context: DriveContext): Promise<Handback | undefined> {
	await backlog_drive_prime.run(context.owner)

	const seeded = await seeded_lanes(context)

	if (seeded === undefined) return undefined
	const last = { state: seeded_state(seeded, context) }
	const holds = await backlog_drive_hold.started()
	const ports = ports_of(context, seeded.lanes, last, holds)
	const end = await backlog_drive.run_loop(last.state, loop_config(context.window_ms), ports)

	await holds.end(end)

	return { end, state: last.state }
}

// joshuafolkken/kit#10124: `run:wake` reads stdout's first line as the verdict, so whatever the drive
// prints on the way — a notification's own log — goes to stderr.
async function drive(context: DriveContext): Promise<number> {
	const handback = await stdout_on_stderr.run(async () => await drive_to_end(context))

	if (handback === undefined) return FAILURE_EXIT_CODE
	report_end(handback.end, handback.state, context)

	return SUCCESS_EXIT_CODE
}

// The machine load is sampled for exactly as long as the drive runs, so a `backlogrun` leaves its own
// load in the lane ledger without a sampler anyone has to start or stop (`lane-sampler.ts`).
async function run_safe(context: DriveContext): Promise<number> {
	const stop_sampling = lane_sampler.start()

	try {
		return await drive(context)
	} catch (error) {
		console.info(`error ${error_text.message_of(error)}`)

		return FAILURE_EXIT_CODE
	} finally {
		lane_launch_cli.keep_pending([])
		stop_sampling()
	}
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const context = backlog_drive_args.parse(argv)

	if (context === undefined) {
		console.error(backlog_drive_args.USAGE)

		return FAILURE_EXIT_CODE
	}

	return await run_safe(context)
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	// Load `.env` on the real command path only, so `JOSH_RETROSPECTIVE` set there reaches the offer read.
	hook_decision.load_environment_file()
	process.exitCode = await run(argv)
}

const backlog_drive_cli = {
	child_ports,
	end_line,
	loop_config,
	merge: backlog_drive_collect.merge,
	merge_token,
	offer_argv: backlog_drive_offer_argv.offer_argv,
	parse: backlog_drive_args.parse,
	ports_of,
	read_offer,
	resume_line: backlog_drive_args.resume_line,
	run,
	seeded_state,
	to_offer,
}

if (cli_entry.is_main(import.meta.url)) await main(process.argv.slice(ARGV_OFFSET))

export { backlog_drive_cli }
