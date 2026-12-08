import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_diagnostics } from '#scripts/agent/agent-diagnostics'
import { agent_role_profile } from '#scripts/agent/agent-role-profile'
import { backlogrun_launch } from '#scripts/backlog/backlogrun-launch'
import { process_identity } from '#scripts/josh/process-identity'
import { lane_close } from '#scripts/lane/lane-close'
import { lane_withdraw_closed } from '#scripts/lane/lane-withdraw-closed'
import { run_carry } from '#scripts/run/carry/run-carry'
import { run_event_setup } from '#scripts/run/event/run-event-setup'
import { run_event_stream } from '#scripts/run/event/run-event-stream'
import { run_headless } from '#scripts/run/headless/run-headless'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_wake } from './run-wake'
import type { WakeContext } from './run-wake-describe'
import { run_wake_driver } from './run-wake-driver'
import { run_wake_loop } from './run-wake-loop'
import { run_wake_ports } from './run-wake-ports'
import { run_wake_resume } from './run-wake-resume'
import { run_wake_session, type LaunchResult } from './run-wake-session'

const make_directory = temporary_directory()

// joshuafolkken/kit#3738: the supervisor says on the run's stream that the judgment session it woke is
// running, so the board tells a session at work from a driver still waiting for one. Only a session
// that started is said: a launch that failed leaves the stage where the driver put it.

const INVOCATION = 'backlogrun --max 5 --idle 30'
const PROFILE = agent_role_profile.DEFAULT_PROFILES.scheduler
const SID = '11111111-1111-4111-8111-111111111111'
const MATERIAL = 'judgment: #278 is untriaged'
const SESSION_PID = 4242
const SWEPT = 'Withdrew #4906.'
const scratch = { directory: '' }

function context(): WakeContext {
	return {
		carry_target: path.join(scratch.directory, 'carry.json'),
		ended_target: path.join(scratch.directory, 'ended.json'),
		wake_target: path.join(scratch.directory, 'wake.json'),
		log_target: path.join(scratch.directory, 'wake.log'),
		event_target: path.join(scratch.directory, 'events.jsonl'),
		git_directory: path.join(scratch.directory, '.git'),
		worktree: scratch.directory,
	}
}

// Wake a session through the supervisor's real port, with the launch itself answering `result`.
function wake(invocation: string, result: LaunchResult): LaunchResult {
	vi.spyOn(run_wake_session, 'launch').mockReturnValue(result)

	return run_wake_ports.ports_for(context(), PROFILE).wake(invocation, SID, MATERIAL)
}

function stages(): Array<string> {
	return run_event_stream
		.read_events(context().event_target)
		.filter((event) => event.kind === run_event_stream.EVENT_KIND.SETUP)
		.map((event) => event.text)
}

// The agent CLI is not installed where CI runs these, so the preflight that reads its version is answered
// here rather than spawned.
beforeEach(() => {
	vi.spyOn(agent_diagnostics, 'check').mockReturnValue({ kind: 'ready' })
	scratch.directory = make_directory('josh-wake-ports-')
})

afterEach(() => {
	vi.restoreAllMocks()
})

// joshuafolkken/kit#8272: the completed session's pid is never the worker's own. A fixed pid that a CI
// worker happened to run as read as a session still at work (and, through the record's owner, as the
// supervisor itself), so pass 1 waited instead of driving. The clock and the session's start-time
// probe are fixed too, so nothing real decides the pass.
const COMPLETED_AT = new Date('2026-11-20T00:00:00.000Z')

function completed_session_pid(): number {
	return process.pid + 1
}

function completed_codex(): ReturnType<typeof run_wake_ports.ports_for> {
	const ports = run_wake_ports.ports_for(context(), agent_role_profile.OPENAI_PROFILES.scheduler)
	const pid = completed_session_pid()

	run_carry.begin_carry(context().carry_target, INVOCATION, { provider: 'openai' })
	ports.hand_off(SID)
	vi.spyOn(run_wake_session, 'launch').mockReturnValue({ kind: 'launched', pid })
	ports.wake(INVOCATION, SID, MATERIAL)
	run_wake.write_wake(
		context().wake_target,
		run_wake.count_wake(run_wake.fresh_wake(INVOCATION, COMPLETED_AT), COMPLETED_AT, pid, SID),
	)
	writeFileSync(`${context().log_target}.${SID}`, '{"type":"turn.completed"}\n')
	vi.spyOn(process_identity, 'is_same_process').mockImplementation((other) => other === process.pid)

	return { ...ports, now: () => COMPLETED_AT }
}

async function run_completed_codex(): Promise<void> {
	vi.spyOn(process_identity, 'read_start').mockReturnValue(undefined)
	const ports = completed_codex()
	const drive = vi.spyOn(run_wake_driver, 'drive').mockResolvedValue({ kind: 'finished' })
	const sleep = vi.fn(async () => {
		run_wake.remove_wake(context().wake_target)
	})
	const production = { ...ports, sleep, retry_closes: async () => undefined }

	expect(await run_wake_loop.run_loop(context().wake_target, production, 0)).toMatchObject({
		reason: 'ended',
	})
	expect(drive).toHaveBeenCalledOnce()
	expect(sleep).not.toHaveBeenCalled()
	expect(run_wake.read_wake(context().wake_target)).toMatchObject({ woke: 1 })
}

it('drives immediately when a Codex session completes before its first poll', async () => {
	await run_completed_codex()
})

it('drives immediately when the worker runs as the pid a fixed session pid would name', async () => {
	vi.spyOn(process, 'pid', 'get').mockReturnValue(SESSION_PID)

	await run_completed_codex()
})

describe('the supervisor waking a judgment session', () => {
	it('says the session is running on the run’s stream once it launched', () => {
		const result = wake(INVOCATION, { kind: 'launched', pid: SESSION_PID })

		expect(result).toStrictEqual({ kind: 'launched', pid: SESSION_PID })
		expect(stages()).toStrictEqual([run_event_setup.STAGE.SESSION])
	})

	it('says nothing when the launch failed', () => {
		const result = wake(INVOCATION, { kind: 'failed', note: 'claude is not on PATH' })

		expect(result.kind).toBe('failed')
		expect(stages()).toStrictEqual([])
	})

	it('says nothing for an invocation it refuses to launch', () => {
		const result = wake('backlogrun --lanes 3', { kind: 'launched', pid: SESSION_PID })

		expect(result.kind).toBe('failed')
		expect(run_wake_session.launch).not.toHaveBeenCalled()
		expect(stages()).toStrictEqual([])
	})
})

// joshuafolkken/kit#5743: the record is the woken session's from its first command, named by the
// transcript its forced id writes before the launch and by the launched process after it.
describe('the supervisor handing the record to a judgment session', () => {
	it('adopts the record for the session before the launch and names its process after it', () => {
		const ports = run_wake_ports.ports_for(context(), PROFILE)

		run_carry.begin_carry(context().carry_target, INVOCATION, run_carry.NO_OWNER, new Date())
		ports.hand_off(SID)
		vi.spyOn(run_wake_session, 'launch').mockReturnValue({ kind: 'launched', pid: SESSION_PID })
		ports.wake(INVOCATION, SID, MATERIAL)

		const read = run_carry.read_carry(context().carry_target)

		expect(read.kind === 'carried' ? read.carry.owner_pid : undefined).toBe(SESSION_PID)
		expect(read.kind === 'carried' ? read.carry.owner_transcript : '').toMatch(`${SID}.jsonl`)
	})

	it('reads the launched session as not at work until its transcript is written', () => {
		const ports = run_wake_ports.ports_for(context(), PROFILE)

		run_carry.begin_carry(context().carry_target, INVOCATION, run_carry.NO_OWNER, new Date())
		ports.hand_off(SID)
		vi.spyOn(run_wake_session, 'launch').mockReturnValue({ kind: 'launched', pid: process.ppid })
		ports.wake(INVOCATION, SID, MATERIAL)

		expect(ports.is_owner_live(ports.read_carry())).toBe(false)
	})
})

// Wake a triage session beside the driver through the real port, after a `triage` hand-back kept its
// resume line.
function wake_beside(): ReturnType<typeof vi.spyOn> {
	const target = context().carry_target
	const carry = run_carry.begin_carry(target, INVOCATION, run_carry.NO_OWNER, new Date())
	if (carry === undefined) throw new Error('Missing carry record')

	run_wake_resume.remember(target, carry, { code: 0, out: 'triage\nresume: --owner 1' })
	vi.spyOn(process_identity, 'read_start').mockReturnValue(undefined)
	const launch = vi
		.spyOn(run_wake_session, 'launch')
		.mockReturnValue({ kind: 'launched', pid: SESSION_PID })

	run_wake_ports.ports_for(context(), PROFILE).wake_beside(INVOCATION, SID, MATERIAL)

	return launch
}

// joshuafolkken/kit#7120: a triage session wakes beside the driver — named on the kept resume line,
// marked as beside it, and never handed the record.
describe('the supervisor waking a triage session beside the driver', () => {
	it('names the launched session on the kept resume line', () => {
		wake_beside()
		const read = run_carry.read_carry(context().carry_target)
		const line =
			read.kind === 'carried' ? run_wake_resume.stored(context().carry_target, read.carry) : ''

		expect(line).toBe(`resume: --owner 1 --triage-pid ${String(SESSION_PID)}`)
	})

	it('hands the record to no one', () => {
		wake_beside()
		const read = run_carry.read_carry(context().carry_target)

		expect(read.kind === 'carried' ? read.carry.owner_pid : SESSION_PID).toBeUndefined()
	})

	it('launches the session marked as beside the driver', () => {
		const launch = wake_beside()

		expect(launch.mock.calls[0]?.[0]).toMatchObject({ env: run_headless.beside_environment() })
	})
})

// joshuafolkken/kit#4509: only the supervisor's own `--loop` watches its code.
describe('run_wake_ports.ports_for — code staleness', () => {
	it('never reads the code as stale when no watch is given', async () => {
		expect(await run_wake_ports.ports_for(context(), PROFILE).is_code_stale()).toBe(false)
	})

	it('answers with the watch it is given', async () => {
		const ports = run_wake_ports.ports_for(context(), PROFILE, async () => true)

		expect(await ports.is_code_stale()).toBe(true)
	})
})

// joshuafolkken/kit#5516: triage waits for the launched parent this repository's launch names.
describe('run_wake_ports.ports_for — the launched parent planning', () => {
	it('drives with the launched parent of this repository as the planning check', async () => {
		const drive = vi.spyOn(run_wake_driver, 'drive').mockResolvedValue({ kind: 'released' })
		const parent = vi.spyOn(backlogrun_launch, 'running_parent').mockReturnValue(SESSION_PID)

		await run_wake_ports.ports_for(context(), PROFILE).drive()
		const is_parent_planning = drive.mock.calls[0]?.[2]

		expect(is_parent_planning?.()).toBe(true)
		expect(parent).toHaveBeenCalledWith(context().git_directory)
	})
})

// joshuafolkken/kit#4915: each pass also withdraws the lanes whose issue was closed as not planned.
describe('run_wake_ports.ports_for — the lanes ended each pass', () => {
	it('retries the incomplete closes, withdraws the closed lanes and says each on stderr', async () => {
		const retry = vi.spyOn(lane_close, 'retry_closes').mockResolvedValue({ closed: [], failed: [] })
		const sweep = vi.spyOn(lane_withdraw_closed, 'withdraw_closed').mockResolvedValue([SWEPT])
		const stderr = vi.spyOn(console, 'error').mockReturnValue()

		await run_wake_ports.ports_for(context(), PROFILE).retry_closes()

		expect(retry).toHaveBeenCalledOnce()
		expect(sweep).toHaveBeenCalledOnce()
		expect(stderr).toHaveBeenCalledExactlyOnceWith(`wake: ${SWEPT}`)
	})
})
