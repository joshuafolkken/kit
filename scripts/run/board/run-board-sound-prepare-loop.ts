import { setImmediate as turn } from 'node:timers/promises'
import { run_board_sound_prepare, type Prepared } from './run-board-sound-prepare'
import { run_board_sound_prepare_queue, type PrepareQueue } from './run-board-sound-prepare-queue'
import { run_board_sound_prepare_wait } from './run-board-sound-prepare-wait'
import type { Theme } from './run-board-theme-defs'

// The sound preparer's thread (`run-board-sound-prepare-worker.ts`): it prepares each theme of its
// queue in turn (`run-board-sound-prepare-queue.ts`), the board's asks read between themes — a theme
// is one synchronous production, so the one in flight finishes before an asked one starts — and sets
// each theme's status in the memory it shares with the board (`run-board-sound-prepare-wait.ts`). It
// ends once every theme is done; a failed one waits for the board's next ask.

const { DONE, FAILED } = run_board_sound_prepare_wait
const { is_idle, queue_of, request, settle, take } = run_board_sound_prepare_queue
const { is_theme } = run_board_sound_prepare

// The board's end of the thread: its asks in, each theme's tally out.
interface LoopPort {
	on: (event: 'message', listener: (value: unknown) => void) => unknown
	postMessage: (value: unknown) => void
}

// What the thread was started with: the themes in their statuses' order, the ones to prepare first,
// and the statuses.
interface Setup {
	themes: Array<Theme>
	first: Array<Theme>
	status: Int32Array
}

type Produce = (theme: Theme) => Prepared

// A running loop: its setup, its port, how a theme is produced, its queue, and the wake of a wait for
// the board's next ask.
interface Loop {
	setup: Setup
	port: LoopPort
	produce: Produce
	queue: PrepareQueue
	asked: { wake: () => void }
}

function themes_in(value: unknown): Array<Theme> {
	return Array.isArray(value) ? value.filter((theme) => is_theme(theme)) : []
}

// The setup the thread's start data carries; none where it carries no statuses.
function setup_of(data: unknown): Setup | undefined {
	if (typeof data !== 'object' || data === null) return undefined
	const { themes, first, status } = data as Partial<Record<keyof Setup, unknown>>

	if (!(status instanceof Int32Array)) return undefined

	return { themes: themes_in(themes), first: themes_in(first), status }
}

// The theme a board's ask names; none for another message.
function asked_of(value: unknown): string | undefined {
	if (typeof value !== 'object' || value === null || !('front' in value)) return undefined

	return typeof value.front === 'string' ? value.front : undefined
}

function on_ask(loop: Loop, value: unknown): void {
	const theme = asked_of(value)

	if (theme === undefined || !is_theme(theme)) return
	request(loop.queue, theme)
	loop.asked.wake()
}

function marked(setup: Setup, theme: Theme, value: number): void {
	const index = setup.themes.indexOf(theme)

	if (index === -1) return
	Atomics.store(setup.status, index, value)
	Atomics.notify(setup.status, index)
}

// One theme produced: its tally posted and its status done, or failed where it threw.
function produced(loop: Loop, theme: Theme): void {
	try {
		loop.port.postMessage(loop.produce(theme))
		marked(loop.setup, theme, DONE)
	} catch {
		marked(loop.setup, theme, FAILED)
	}
}

function is_all_done(setup: Setup): boolean {
	return setup.themes.every((_, index) => Atomics.load(setup.status, index) === DONE)
}

// The next theme to produce, waiting for the board's ask while none is queued.
async function next_theme(loop: Loop): Promise<Theme | undefined> {
	if (is_idle(loop.queue)) {
		await new Promise<void>((resolve) => {
			loop.asked.wake = resolve
		})
	}

	const theme = take(loop.queue)

	return theme !== undefined && is_theme(theme) ? theme : undefined
}

// Themes produced one at a time, a turn of the thread's loop between them so asks are read, until
// every theme is done.
async function step(loop: Loop): Promise<void> {
	if (is_all_done(loop.setup)) return
	const theme = await next_theme(loop)

	if (theme !== undefined) produced(loop, theme)
	settle(loop.queue)
	await turn()
	await step(loop)
}

// Every theme of the queue prepared in turn, the board's asks taken between them; returns once every
// theme is done.
async function run(
	port: LoopPort,
	setup: Setup,
	produce: Produce = run_board_sound_prepare.prepared,
): Promise<void> {
	const queue = queue_of(run_board_sound_prepare.order_of(setup.first))
	const loop: Loop = { setup, port, produce, queue, asked: { wake: (): void => undefined } }

	port.on('message', (value) => {
		on_ask(loop, value)
	})
	await step(loop)
}

const run_board_sound_prepare_loop = { run, setup_of }

export { run_board_sound_prepare_loop, type LoopPort, type Setup }
