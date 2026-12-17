import { time_phase_fixture } from '#tools/time/time-phase-fixture'
import { describe, expect, it } from 'vitest'
import { time_background } from './time-background'
import { GATE_PHASE } from './time-phase-names'
import type { Span } from './time-spans'

// joshuafolkken/kit#1662: a command taken into the background was recorded as its launch call and
// nothing more, so `gate` counted the two seconds the launch took while the gate itself ran for
// minutes under whatever span happened to come next.
//
// The timeline builder is `time-phase-fixture.ts`'s, because every question here is about *when* a
// span sits rather than about how it was classified.

const { MINUTE_MS, span, GATE_COMMAND, PR_COMMAND } = time_phase_fixture

const GATE_ID = 'b3sods4bd'
const OTHER_ID = 'second-run'
const LAUNCH_BODY = `Command running in background with ID: ${GATE_ID}. Output is being written to: /tmp/tasks/${GATE_ID}.output`
const MOVED_BODY = `Command did not complete within its 600s timeout and was moved to the background (ID: ${GATE_ID}). Output is being written to: /tmp/tasks/${GATE_ID}.output`
const JOIN_COMMAND = `tail -25 /private/tmp/claude-501/proj/session/tasks/${GATE_ID}.output`
const FINISH_NOTICE = `<task-notification>\n<task-id>${GATE_ID}</task-id>\n<tool-use-id>toolu_01W</tool-use-id>\n<status>completed</status>\n</task-notification>`

function at(minute: number): number {
	return minute * MINUTE_MS
}

// A launch whose command the harness said had finished the moment the launch call returned, which is
// the shape every case predating joshuafolkken/kit#1696 was written in: the first reading of any kind
// is then a reading that saw it end. A case about a poll names a later instant instead.
function launch(start_minute: number, minutes: number, extra: Partial<Span> = {}): Span {
	return span(start_minute, minutes, {
		josh_command: GATE_COMMAND,
		background_id: GATE_ID,
		background_ended_ms: at(start_minute + minutes),
		...extra,
	})
}

function join(start_minute: number, minutes: number, id = GATE_ID): Span {
	return span(start_minute, minutes, { reads_background: id })
}

function minutes_of(duration_ms: number): number {
	return duration_ms / MINUTE_MS
}

// The shape the issue is about: the gate is launched, the review runs beside it for six minutes, and
// the output is read back only afterwards.
const OVERLAPPED: ReadonlyArray<Span> = [launch(0, 1), span(1, 6, { label: 'Skill' }), join(7, 1)]

// Two commands outstanding at once, and the second's run is the *longer* of the two — so ordering by
// run length would charge everything after the second launch to the first. The gate runs minute 0 to
// minute 7; the pull request is launched at minute 2 and runs to minute 11.
const OVERLAPPING: ReadonlyArray<Span> = [
	launch(0, 1),
	launch(2, 1, { background_id: OTHER_ID, josh_command: PR_COMMAND }),
	span(4, 1),
	join(6, 1),
	join(10, 1, OTHER_ID),
]

// The shape joshuafolkken/kit#1696 is about: the gate is launched, polled at minute 2 while it is
// still running, and read back only after the notice at minute 8 said it had ended.
const POLLED: ReadonlyArray<Span> = [
	launch(0, 1, { background_ended_ms: at(8) }),
	join(2, 1),
	join(8, 1),
]

describe('time_background.launch_id', () => {
	it('reads the id the harness assigned out of the launch result', () => {
		expect(time_background.launch_id(LAUNCH_BODY)).toBe(GATE_ID)
	})

	// joshuafolkken/kit#3304: a foreground call that outran its timeout is moved to the background.
	it('reads the id out of a call moved to the background at its timeout', () => {
		expect(time_background.launch_id(MOVED_BODY)).toBe(GATE_ID)
	})

	// Every other tool result in a transcript goes through the same reader, so a body that says nothing
	// about a background run has to answer with nothing rather than with its first word.
	it('answers with nothing for a body that launched nothing', () => {
		expect(time_background.launch_id('done')).toBe(time_background.NO_BACKGROUND)
	})
})

describe('time_background.agent_launch_id', () => {
	const AGENT_ID = 'a6b97a47275a1a193'

	it('reads the agent id out of a background subagent launch result', () => {
		const body = `Async agent launched successfully. (internal metadata)\nagentId: ${AGENT_ID} (internal ID)`

		expect(time_background.agent_launch_id(body)).toBe(AGENT_ID)
	})

	// joshuafolkken/kit#4347: the #4344 child resumed its investigator with `SendMessage`, and this is
	// the result the harness wrote for it.
	it('reads the agent id out of a SendMessage result that resumed a subagent', () => {
		const pin = `"pin":{"id":"${AGENT_ID}","name":"${AGENT_ID}","ref":"d632ac"}`
		const body = `{"success":true,"message":"Resuming agent a6b97a4","resumedAgentId":"${AGENT_ID}",${pin}}`

		expect(time_background.agent_launch_id(body)).toBe(AGENT_ID)
	})

	it('ignores a transcript line a command printed that carries a resume result', () => {
		const result = `"toolUseResult":{"success":true,"resumedAgentId":"${AGENT_ID}"}`
		const body = `{"parentUuid":"p1","type":"user",${result}}`

		expect(time_background.agent_launch_id(body)).toBe(time_background.NO_BACKGROUND)
	})

	// A command launch is `launch_id`'s, so the timeline windows never see a subagent.
	it.each([LAUNCH_BODY, 'done', `quoted: Async agent launched\nagentId: ${AGENT_ID}`])(
		'answers with nothing for %s',
		(body) => {
			expect(time_background.agent_launch_id(body)).toBe(time_background.NO_BACKGROUND)
		},
	)
})

describe('time_background.finished_id', () => {
	it('reads the id out of the notice the harness writes when the task ends', () => {
		expect(time_background.finished_id(FINISH_NOTICE)).toBe(GATE_ID)
	})

	// Every user line goes through the same reader, and a body that merely quotes a notice is text —
	// the same hazard the join reader unquotes for. Anchoring at the start is what tells them apart.
	it('ignores a notice quoted inside a longer body', () => {
		expect(time_background.finished_id(`see ${FINISH_NOTICE}`)).toBe(time_background.NO_BACKGROUND)
	})

	it('answers with nothing for a line that is not a notice', () => {
		expect(time_background.finished_id('do the thing')).toBe(time_background.NO_BACKGROUND)
	})
})

// joshuafolkken/kit#9862: a hand-back arrived before the notice, and the stop in between was refused.
describe('time_background.hand_back_agent_id', () => {
	const AGENT_ID = 'a5438e70cb63c7379'
	const HAND_BACK = `<agent-message from="${AGENT_ID}">\n[Subagent hand-back] done`

	it('reads the agent id out of a subagent hand-back', () => {
		expect(time_background.hand_back_agent_id(HAND_BACK)).toBe(AGENT_ID)
	})

	it.each([
		`see ${HAND_BACK}`,
		`<agent-message from="${AGENT_ID}">\nstill working`,
		`<agent-message from="${AGENT_ID}">\nwill send [Subagent hand-back] when the gate passes`,
	])('answers with nothing for %j', (body) => {
		expect(time_background.hand_back_agent_id(body)).toBe(time_background.NO_BACKGROUND)
	})
})

describe('time_background.stopped_id', () => {
	const stopped = JSON.stringify({
		message: `Successfully stopped task: ${GATE_ID} (pnpm josh gate)`,
		task_id: GATE_ID,
	})

	it('reads the id out of the result a TaskStop call writes', () => {
		expect(time_background.stopped_id(stopped)).toBe(GATE_ID)
	})

	it('ignores a stop result quoted inside a longer body', () => {
		expect(time_background.stopped_id(`see ${stopped}`)).toBe(time_background.NO_BACKGROUND)
	})
})

describe('time_background.finished_at', () => {
	it('keys the instant a task ended by the id the launch announced', () => {
		const lines = [{ finished_background: GATE_ID, timestamp_ms: at(8) }]

		expect(time_background.finished_at(lines).get(GATE_ID)).toBe(at(8))
	})

	// The harness resumes a task under the same id where one can be resumed, so a second notice
	// belongs to work done after the run a launch started rather than to that run.
	it('keeps the first notice for an id rather than the last', () => {
		const lines = [
			{ finished_background: GATE_ID, timestamp_ms: at(8) },
			{ finished_background: GATE_ID, timestamp_ms: at(20) },
		]

		expect(time_background.finished_at(lines).get(GATE_ID)).toBe(at(8))
	})

	it('holds nothing for a session in which no task ended', () => {
		const lines = [{ finished_background: time_background.NO_BACKGROUND, timestamp_ms: at(1) }]

		expect(time_background.finished_at(lines).size).toBe(0)
	})
})

describe('time_background.read_id', () => {
	it('reads the id out of the output path the joining call names', () => {
		expect(time_background.read_id(JOIN_COMMAND)).toBe(GATE_ID)
	})

	// This repository's issue and comment bodies quote command chains constantly, so a path merely
	// described inside a quoted argument is text rather than a join of anything.
	it('ignores an output path that only appears inside quoted text', () => {
		const described = `gh api repos/o/r/issues/1/comments -f body="read tasks/${GATE_ID}.output"`

		expect(time_background.read_id(described)).toBe(time_background.NO_BACKGROUND)
	})
})

describe('time_background.read_id_of', () => {
	it('reads the path out of a call that names the output file', () => {
		expect(time_background.read_id_of({ command: JOIN_COMMAND })).toBe(GATE_ID)
	})

	// `BashOutput` is the other spelling of the same join, and it carries the shell id in a field
	// rather than naming a path — so a reader that matched only the path would report every run
	// joined that way as never read, which is the defect this module exists to remove.
	it('reads the shell id a tool carries in a field of its own', () => {
		expect(time_background.read_id_of({ bash_id: GATE_ID })).toBe(GATE_ID)
	})

	it('answers with nothing for a call that joins nothing', () => {
		expect(time_background.read_id_of({ command: 'git status' })).toBe(
			time_background.NO_BACKGROUND,
		)
	})
})

describe('time_background.runs', () => {
	it('pairs a launch with the call that reads its output', () => {
		const [run] = time_background.runs(OVERLAPPED)

		expect([run?.is_read, minutes_of(run?.ended_ms ?? 0)]).toEqual([true, 8])
	})

	// A run reads one output file several times — a `tail` and then a few `grep`s — and every reading
	// after the first is work on a result already in hand rather than time spent waiting for it.
	it('closes the run at the first reading after it ended rather than the last', () => {
		const [run] = time_background.runs([launch(0, 1), join(3, 1), join(6, 2)])

		expect(minutes_of(run?.ended_ms ?? 0)).toBe(4)
	})

	// joshuafolkken/kit#1696: `BashOutput` is the tool a run polls progress with, so once that spelling
	// became detectable a look thirty seconds in closed the window on a command that ran for minutes.
	it('does not close the run at a reading made before it ended', () => {
		const [run] = time_background.runs(POLLED)

		expect(minutes_of(run?.ended_ms ?? 0)).toBe(9)
	})

	// The join shape this repository recommends for a wait — an `until grep -q … <output>` loop, or a
	// `Monitor` until-loop — is issued before the command finished and returns after it. Judged by
	// where the reading *starts* it would be discarded, and a run whose only join was that shape would
	// go from measured to not measured, which is the regression this module exists to remove.
	it('closes the run at a blocking wait that returned after it ended', () => {
		const spans = [launch(0, 1, { background_ended_ms: at(8) }), join(2, 7)]

		expect(minutes_of(time_background.runs(spans)[0]?.ended_ms ?? 0)).toBe(9)
	})

	// The worse half of the same defect: the short number was reported as measured, so no
	// `background runtime not measured` note said the reading could not be trusted.
	it('reports a run read only before it ended as unread', () => {
		const [run] = time_background.runs([launch(0, 1, { background_ended_ms: at(8) }), join(2, 1)])

		expect(run?.is_read).toBe(false)
	})

	// Nothing in the transcript then says when the command ended, so no reading can be known to have
	// seen it — the same answer as a launch nobody read at all, rather than the first reading's instant.
	it('reports a launch no notice named as unread', () => {
		const spans = [launch(0, 1, { background_ended_ms: time_background.NO_FINISH }), join(7, 1)]

		expect(time_background.runs(spans)[0]?.is_read).toBe(false)
	})

	it('reports a launch nobody read back as unread', () => {
		const [run] = time_background.runs([launch(0, 1), span(1, 5)])

		expect(run?.is_read).toBe(false)
	})
})

describe('time_background.positioned', () => {
	// The measurement the issue asks for: what the command took, which is the field a per-invocation
	// row reads, while its share of the wall clock is untouched so the phase totals still reconstruct
	// the elapsed time.
	it('gives the launch the length of the command it started', () => {
		const [placed] = time_background.positioned(OVERLAPPED)

		expect([
			minutes_of(placed?.own_duration_ms ?? 0),
			minutes_of(placed?.duration_ms ?? 0),
		]).toEqual([8, 1])
	})

	it('stamps the spans inside the window with the command they ran beside', () => {
		const placed = time_background.positioned(OVERLAPPED)

		expect(placed.map((one) => one.background_command)).toEqual([
			GATE_COMMAND,
			GATE_COMMAND,
			GATE_COMMAND,
		])
	})

	// A launch nobody read back has no window, so there is nothing to widen and nothing to stamp — the
	// launch seconds stay exactly what the transcript recorded.
	it('leaves an unread launch at the length its own call took', () => {
		const [placed] = time_background.positioned([launch(0, 1), span(1, 5)])

		expect(minutes_of(placed?.own_duration_ms ?? 0)).toBe(1)
	})

	it('leaves a run that backgrounded nothing exactly as it was', () => {
		const plain = [span(0, 1), span(1, 2)]

		expect(time_background.positioned(plain)).toEqual(plain)
	})
})

describe('time_background.positioned — two commands outstanding at once', () => {
	// An unread launch inside another command's window is still its own run: resolved by the window it
	// merely sits in, it would be stamped with a second command and its minutes charged to that phase.
	it('does not stamp an unread launch with the enclosing command', () => {
		const spans = [
			launch(0, 1),
			launch(2, 1, { background_id: OTHER_ID, josh_command: PR_COMMAND }),
			join(6, 1),
		]

		expect(time_background.positioned(spans)[1]?.background_command).toBe(PR_COMMAND)
	})

	it('charges a span to the run launched most recently before it', () => {
		expect(time_background.positioned(OVERLAPPING)[2]?.background_command).toBe(PR_COMMAND)
	})

	// The regression the enclosing lookup had: the second launch sits inside the first's window, so a
	// launch placed by that window is handed the first command's length rather than its own.
	it('gives a second launch inside another window its own length', () => {
		const placed = time_background.positioned(OVERLAPPING)

		expect(minutes_of(placed[1]?.own_duration_ms ?? 0)).toBe(9)
	})
})

describe('time_background.unread_phases', () => {
	it('names the phase whose command was never read back', () => {
		const unread = time_background.unread_phases([launch(0, 1), span(1, 5)])

		expect([...unread]).toEqual([GATE_PHASE])
	})

	// The note joshuafolkken/kit#1696 restores: a phase whose command was only ever polled has no
	// runtime in the transcript, and saying so is what stops the launch call's seconds reading as one.
	it('names the phase whose command was only polled while it ran', () => {
		const spans = [launch(0, 1, { background_ended_ms: at(8) }), join(2, 1)]

		expect([...time_background.unread_phases(spans)]).toEqual([GATE_PHASE])
	})

	it('names nothing where the command was read back', () => {
		expect([...time_background.unread_phases(OVERLAPPED)]).toEqual([])
	})

	it('names nothing where the command was read back after a poll', () => {
		expect([...time_background.unread_phases(POLLED)]).toEqual([])
	})
})
