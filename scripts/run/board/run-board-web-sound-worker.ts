/// <reference lib="dom" />
import {
	run_board_sound_prepare_loop,
	type LoopHost,
	type LoopPort,
} from './run-board-sound-prepare-loop'
import { run_board_sound_wav } from './run-board-sound-wav'
import { run_board_sound_store } from './run-board-web-sound-store'

// The served board's sound preparer in a browser: the entry of the worker bundle
// (`scripts/build/build-board-web.ts`), a classic script the page starts as a `Worker`
// (`run-board-web-sound-prepare.ts`). It runs the terminal's own loop (`run-board-sound-prepare-loop.ts`)
// over the worker's messages: the page's thread synthesizes nothing, so every sound the page plays is
// one made here — the board's cues first, as it starts.
//
// The page's first message is the setup — its sources digest — and every later one is an ask or the
// close. Its store is the page's code (`run-board-web-sound-store.ts`) never opened, so it keeps what
// it renders in memory alone and never writes IndexedDB: each sound written here is sent to the page
// as `{ wrote, bytes, digest }` before the ask's `done`, and the
// page writes it through its own store. The digest is this bundle's: the page refuses bytes of any
// other (a stale worker file with a newer page), as the loop refuses a setup of another digest.

// What the worker's global scope is to this module: its messages in, its posts out and its end.
interface WorkerScope {
	addEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void
	postMessage: (message: unknown) => void
	close: () => void
}

// A turn of the worker's event loop between jobs, so the page's asks are read.
async function turned(): Promise<void> {
	await new Promise((resolve) => {
		setTimeout(resolve, 0)
	})
}

// A browser holds no heap figures nor thread CPU time to read: nothing is recycled, no CPU told.
function none(): number {
	return 0
}

const WORKER_HOST: LoopHost = { turn: turned, held_bytes: none, cpu_ms: none }

// Each sound the loop writes sent to the page too, copied by the message as any value is.
function forwarding(scope: WorkerScope): void {
	const write = run_board_sound_store.write.bind(run_board_sound_store)

	run_board_sound_store.write = (handle, wav): void => {
		write(handle, wav)
		scope.postMessage({ wrote: handle, bytes: wav, digest: run_board_sound_wav.digest() })
	}
}

// The loop's port over the worker's scope: the page's messages after its setup, the loop's out.
function port_of(scope: WorkerScope, listeners: Array<(value: unknown) => void>): LoopPort {
	return {
		on: (_event, listener) => {
			listeners.push(listener)
		},
		postMessage: (value) => {
			scope.postMessage(value)
		},
	}
}

// The loop run on the setup `data` until the page closes it or the digests differ; the worker then ends.
async function ran(scope: WorkerScope, port: LoopPort, data: unknown): Promise<void> {
	await run_board_sound_prepare_loop.run(
		port,
		run_board_sound_prepare_loop.setup_of(data),
		WORKER_HOST,
	)
	scope.close()
}

// The worker served: its first message the setup, each later one handed to the loop. It says it is
// loaded at once — its first message, so the page hears it ran (`run-board-sound-prepare-listen.ts`).
function served(scope: WorkerScope): void {
	const listeners: Array<(value: unknown) => void> = []
	const state = { is_set: false }

	forwarding(scope)
	scope.addEventListener('message', (event) => {
		if (state.is_set) {
			for (const listener of listeners) listener(event.data)

			return
		}

		state.is_set = true
		void ran(scope, port_of(scope, listeners), event.data)
	})
	scope.postMessage({ loaded_ms: performance.now() })
}

const run_board_web_sound_worker = { served }

// Only a worker's scope has `importScripts`: imported anywhere else — a test — nothing is served.
if (Reflect.has(globalThis, 'importScripts')) served(globalThis)

export { run_board_web_sound_worker, type WorkerScope }
