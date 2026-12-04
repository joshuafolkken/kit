import { setImmediate as turned } from 'node:timers/promises'
import { vi } from 'vitest'
import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'
import type {
	LoopHost,
	LoopPort,
	run_board_sound_prepare_loop as PrepareLoop,
} from './run-board-sound-prepare-loop'
import { run_board_sound_store } from './run-board-sound-store'
import { run_board_sound_wav } from './run-board-sound-wav'

// A test board's sound preparer in this process, as a terminal's is a thread of its own: the preparer's
// own loop (`run-board-sound-prepare-loop.ts`) on a module graph loaded afresh — so the board's hold on
// its thread's renders is not the preparer's, as a thread's modules are its own — writing the board's
// store, and every message each way delivered on a later turn, as between threads.

type LoopModules = [
	{ run_board_sound_prepare_loop: typeof PrepareLoop },
	{ run_board_sound_store: typeof run_board_sound_store },
]

const book = run_board_sound_prepare_book

// A turn of this process's event loop, as a thread's own; nothing held, no CPU read.
const HOST: LoopHost = { turn: turned, held_bytes: () => 0, cpu_ms: () => 0 }

// `deliver` called on a later turn.
function later(deliver: () => void): void {
	setImmediate(deliver)
}

// A loop started on its own modules, its link the board's book hears it by.
function started([{ run_board_sound_prepare_loop }]: LoopModules): Link {
	const listeners: Array<(value: unknown) => void> = []
	const link: Link = {
		post: (message) => {
			later(() => {
				for (const listener of listeners) listener(message)
			})
		},
		close: () => {
			link.post({ close: true })
		},
	}
	const port: LoopPort = {
		on: (_event, listener) => {
			listeners.push(listener)
		},
		postMessage: (value) => {
			later(() => {
				book.heard(link, value)
			})
		},
	}

	void run_board_sound_prepare_loop.run(port, { digest: run_board_sound_wav.digest() }, HOST)

	return link
}

// The preparer's modules, loaded afresh; its store writes where the board's reads, a scratch store a
// test set included.
async function loaded(): Promise<LoopModules> {
	vi.resetModules()
	const modules: LoopModules = [
		await import('./run-board-sound-prepare-loop'),
		await import('./run-board-sound-store'),
	]

	modules[1].run_board_sound_store.scope = () => run_board_sound_store.scope()

	return modules
}

// An in-process preparer offered to the board's book: each start runs a loop of its own.
async function offered(): Promise<void> {
	const modules = await loaded()

	book.offer(() => started(modules))
}

// A preparer offered to the board's book that answers each ask made ready once the asking code yields —
// on a microtask, so a board whose test sleep awaits no timer still hears it before its next frame —
// rendering nothing: what the store lacks stays missing, and sounds nothing.
function answering(): void {
	const link: Link = {
		post: (message) => {
			const { id } = message as { id: string }

			queueMicrotask(() => {
				book.heard(link, { id, event: 'start' })
				book.heard(link, { id, event: 'done' })
			})
		},
		close: vi.fn<() => void>(),
	}

	book.offer(() => link)
}

const run_board_sound_preparer_fixture = { offered, answering }

export { run_board_sound_preparer_fixture }
