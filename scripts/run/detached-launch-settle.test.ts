import { readFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { detached_launch, type LaunchRequest } from './detached-launch'
import { run_handoff_final } from './handoff/run-handoff-final'

// joshuafolkken/kit#9616: a `kickoff new` child is answered at its final message naming the Issue,
// while its exit is left to it.

const make_directory = temporary_directory()

const ISSUE_URL = 'https://github.com/joshuafolkken/kit/issues/5400'
const RESULT_LINE = JSON.stringify({ type: 'result', result: `Filed ${ISSUE_URL}` })
const PROGRESS_LINE = JSON.stringify({ type: 'result', result: 'Still working' })
// A child that keeps running far past the test's own timeout once it has printed its lines.
const LINGER_MS = 60_000
const QUICK_MS = 10

function printed(line: string): string {
	return `process.stdout.write(${JSON.stringify(line.concat('\n'))});`
}

function source(lines: ReadonlyArray<string>, linger_ms: number): string {
	return `${lines.map((line) => printed(line)).join('')} setTimeout(() => {}, ${String(linger_ms)});`
}

async function launched(
	request: LaunchRequest,
): ReturnType<typeof detached_launch.launch_attached> {
	const errors: Array<string> = []
	const result = await detached_launch.launch_attached(request, (note) => {
		errors.push(note)
	})

	expect(errors).toStrictEqual([])

	return result
}

function request_of(
	lines: ReadonlyArray<string>,
	linger_ms: number,
	settles?: LaunchRequest['settles'],
): LaunchRequest {
	const directory = make_directory('attached-settle-')

	return {
		argv: { command: process.execPath, args: ['-e', source(lines, linger_ms)] },
		cwd: directory,
		log_path: path.join(directory, 'output.log'),
		settles,
	}
}

describe('detached_launch.launch_attached — settles', () => {
	it('answers at the settling line while the child still runs, with the line logged', async () => {
		const request = request_of([PROGRESS_LINE, RESULT_LINE], LINGER_MS, run_handoff_final.settles)

		expect(await launched(request)).toMatchObject({
			kind: 'completed',
			exit_code: 0,
			settled: true,
		})
		expect(readFileSync(request.log_path ?? '', 'utf8')).toContain(ISSUE_URL)
	})

	it('waits for the exit when no line settles', async () => {
		const request = request_of([PROGRESS_LINE], QUICK_MS, run_handoff_final.settles)

		expect(await launched(request)).toStrictEqual({
			kind: 'completed',
			pid: expect.any(Number),
			exit_code: 0,
		})
	})

	it('waits for the exit without settles, even past a line naming the Issue', async () => {
		expect(await launched(request_of([RESULT_LINE], QUICK_MS))).not.toHaveProperty('settled')
	})
})
