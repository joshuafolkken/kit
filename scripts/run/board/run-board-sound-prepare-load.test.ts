import { MessageChannel, receiveMessageOnPort, type MessagePort } from 'node:worker_threads'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_prepare_load } from './run-board-sound-prepare-load'

// The preparer thread's load beat on a real MessagePort: while its modules load it says it is loading
// once every `LOAD_BEAT_MS`, and nothing more once they are in. Fake timers: no time passes for real.

const { LOAD_BEAT_MS, loaded_beating } = run_board_sound_prepare_load
const BEATS = 3

// Every message waiting on `port`, taken.
function taken(port: MessagePort): Array<unknown> {
	const messages: Array<unknown> = []

	for (let waiting = receiveMessageOnPort(port); waiting !== undefined;) {
		messages.push(waiting.message)
		waiting = receiveMessageOnPort(port)
	}

	return messages
}

// A load through `port` the test ends: its result, and how it is let in.
function gated(port: MessagePort): { loading: Promise<string>; open: (value: string) => void } {
	const gate: { open: (value: string) => void } = { open: () => undefined }
	const loading = loaded_beating(
		port,
		async () =>
			await new Promise<string>((resolve) => {
				gate.open = resolve
			}),
	)

	return {
		loading,
		open: (value) => {
			gate.open(value)
		},
	}
}

afterEach(() => {
	vi.useRealTimers()
})

describe('run_board_sound_prepare_load.loaded_beating', () => {
	it('beats once a beat while loading, and stops once loaded', async () => {
		vi.useFakeTimers()
		const { port1, port2 } = new MessageChannel()
		const { loading, open } = gated(port1)

		vi.advanceTimersByTime(BEATS * LOAD_BEAT_MS)
		const while_loading = taken(port2)

		open('loop')
		const loaded = await loading

		vi.advanceTimersByTime(BEATS * LOAD_BEAT_MS)
		port1.close()

		expect([loaded, while_loading, taken(port2)]).toStrictEqual([
			'loop',
			Array.from({ length: BEATS }, () => ({ loading: true })),
			[],
		])
	})
})
