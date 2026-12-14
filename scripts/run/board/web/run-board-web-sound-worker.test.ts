import vm from 'node:vm'
import { board_web_boundary } from '#scripts/build/build-board-web'
import { run_board_sound_prepare } from '#scripts/run/board/sound/run-board-sound-prepare'
import { run_board_sound_prepare_book } from '#scripts/run/board/sound/run-board-sound-prepare-book'
import { run_board_sound_wav } from '#scripts/run/board/sound/run-board-sound-wav'
import { run_board_theme_defs } from '#scripts/run/board/theme/run-board-theme-defs'
import { build } from 'esbuild'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { run_board_web_asset } from './run-board-web-asset'
import { run_board_web_sound_prepare, type WebWorker } from './run-board-web-sound-prepare'
import { run_board_sound_store } from './run-board-web-sound-store'
import { run_board_web_sound_worker, type WorkerScope } from './run-board-web-sound-worker'

// The sound worker as a browser runs it: the built worker bundle (`scripts/build/build-board-web.ts`)
// run as a classic script in a context of its own — its own modules, store and render count, as a
// worker's are — and started by the page's preparer (`run-board-web-sound-prepare.ts`) through a
// real `MessageChannel`. Asked for a theme's first showing and a ROW's sound, it renders them and the
// page's store holds them after, the page's own thread having rendered nothing; given another digest
// it refuses to run.

vi.mock('../sound/run-board-sound-store', async () => await import('./run-board-web-sound-store'))

const book = run_board_sound_prepare_book
const THEME = 'trace'
const ROW = { kind: 'row', letters: 7, text: 'WORKING', key: '7' } as const
// The bundle is built, then run in a context of its own (seconds even to refuse a digest) and a
// theme's first showing rendered, on a loaded machine.
const WORKER_MS = 120_000
const built = { code: '' }
const OTHER_DIGEST = 'another digest'
const FIXTURE_HANDLE = 'web-sound:fixture.wav'

// The worker bundle as the build writes it.
async function worker_code(): Promise<string> {
	const { outputFiles } = await build(board_web_boundary.bundle_options('/tmp'))
	const file = outputFiles.find((each) => each.path.endsWith(run_board_web_asset.WORKER_FILE))

	return file?.text ?? ''
}

// The worker's global scope in a context of its own: what it posts goes out through `outside`, what the
// page posts comes in from it.
function context_of(outside: MessagePort): vm.Context {
	const listeners: Array<(event: { data: unknown }) => void> = []
	const scope = {
		importScripts: (): void => undefined,
		performance,
		setTimeout,
		addEventListener: (_type: string, listener: (event: { data: unknown }) => void): void => {
			listeners.push(listener)
		},
		postMessage: (message: unknown): void => {
			outside.postMessage(message)
		},
		close: (): void => {
			outside.close()
		},
	}

	outside.addEventListener('message', (event) => {
		for (const listener of listeners) listener({ data: event.data })
	})
	outside.start()

	return vm.createContext(scope)
}

// The built worker bundle run as a worker runs it, its scope's posts going out through `outside`.
function ran(outside: MessagePort): void {
	// eslint-disable-next-line sonarjs/code-eval -- the board's own worker bundle, run as a browser would
	vm.runInContext(built.code, context_of(outside))
}

// A `Worker` running the built bundle: the page's end of the channel, the script run on the other.
function started(): WebWorker {
	const { port1, port2 } = new MessageChannel()

	ran(port2)
	port1.start()

	return {
		postMessage: (message) => {
			port1.postMessage(message)
		},
		terminate: () => {
			port1.close()
		},
		addEventListener: (type, listener) => {
			if (type === 'message') port1.addEventListener('message', listener)
		},
	}
}

beforeAll(async () => {
	built.code = await worker_code()
	vi.spyOn(run_board_sound_store, 'sources_digest').mockReturnValue(
		board_web_boundary.sources_digest(),
	)
}, WORKER_MS)

afterEach(() => {
	book.reset()
})

describe('the worker bundle', () => {
	it('is a classic script with no Node import, carrying the sources digest', () => {
		expect(built.code).not.toMatch(/\bimport\b|require\(|node:/u)
		expect(built.code).toContain(board_web_boundary.sources_digest())
	})

	it(
		"refuses to run under a page's other digest",
		async () => {
			const { port1, port2 } = new MessageChannel()
			const answers: Array<unknown> = []

			ran(port2)
			port1.addEventListener('message', (event) => {
				answers.push(event.data)
			})
			port1.start()
			port1.postMessage({ digest: OTHER_DIGEST })
			await vi.waitFor(() => {
				expect(answers).toContainEqual({ mismatch: true })
			})
			port1.close()
		},
		WORKER_MS,
	)
})

// A worker scope the test reads: what it posted, and whether it closed.
interface Scope {
	scope: WorkerScope
	posted: Array<unknown>
	tell: (data: unknown) => void
	closed: { is_done: boolean }
}

function scope_of(): Scope {
	const posted: Array<unknown> = []
	const listeners: Array<(event: MessageEvent) => void> = []
	const closed = { is_done: false }

	return {
		scope: {
			addEventListener: (_type, listener) => {
				listeners.push(listener)
			},
			postMessage: (message) => {
				posted.push(message)
			},
			close: () => {
				closed.is_done = true
			},
		},
		posted,
		tell: (data) => {
			for (const listener of listeners) listener(new MessageEvent('message', { data }))
		},
		closed,
	}
}

// What a worker served posts as its store writes `wav` and the page sets it up under another digest,
// once it has closed.
async function served_writing(wav: Uint8Array): Promise<Scope['posted']> {
	const { scope, posted, tell, closed } = scope_of()

	run_board_web_sound_worker.served(scope)
	run_board_sound_store.write(FIXTURE_HANDLE, wav)
	tell({ digest: OTHER_DIGEST })
	await vi.waitFor(() => {
		expect(closed.is_done).toBe(true)
	})

	return posted
}

describe('run_board_web_sound_worker.served', () => {
	it('says it is loaded first, sends each sound written with its digest, and ends on another digest', async () => {
		const wav = new Uint8Array([1, 2, 3])
		const [loaded, sent, mismatch] = await served_writing(wav)

		expect(loaded).toHaveProperty('loaded_ms')
		expect(sent).toStrictEqual({
			wrote: FIXTURE_HANDLE,
			bytes: wav,
			digest: run_board_sound_wav.digest(),
		})
		expect(mismatch).toStrictEqual({ mismatch: true })
	})
})

describe('the worker bundle started by the page', () => {
	it(
		"prepares a theme's first showing and a ROW's sound into the page's store, the page rendering nothing",
		async () => {
			const renders = run_board_sound_wav.render_count()
			const { score } = run_board_theme_defs.THEME_DEFS[THEME]

			run_board_web_sound_prepare.offer({ worker_url: 'worker.js' }, started)
			const outcomes = await Promise.all([
				book.ask(THEME),
				book.ask({ id: `${THEME}:row:${ROW.key}`, theme: THEME, sound: ROW }),
			])

			expect(outcomes).toStrictEqual(['ready', 'ready'])
			expect(
				run_board_sound_wav.would_render(() => {
					run_board_sound_prepare.first_showing(THEME)
					score.row(ROW.letters, ROW.text)
				}),
			).toBe(false)
			expect(run_board_sound_wav.render_count()).toBe(renders)
			book.close()
		},
		WORKER_MS,
	)
})
