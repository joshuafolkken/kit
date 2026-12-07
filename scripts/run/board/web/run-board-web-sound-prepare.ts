/// <reference lib="dom" />
import {
	run_board_sound_prepare_book,
	type Link,
} from '#scripts/run/board/sound/run-board-sound-prepare-book'
import {
	run_board_sound_prepare_listen,
	type Listened,
} from '#scripts/run/board/sound/run-board-sound-prepare-listen'
import { run_board_sound_wav } from '#scripts/run/board/sound/run-board-sound-wav'
import { run_board_sound_store } from './run-board-web-sound-store'

// The served board's sound preparer in a browser, as a terminal's is a thread of its own
// (`run-board-sound-prepare-thread.ts`): the worker bundle (`run-board-web-sound-worker.ts`) started as
// a `Worker` as the page loads (`offer`), and again by the next ask after one is dropped — a sound-on
// start asks for its theme and opening and waits for the answer under the loading box
// (`run-board-sound-showing.ts` → `launched`). The board's book is the terminal's, so a theme's first
// showing, an event's and a part's sound wait and sound by the terminal's rules; the page's thread
// synthesizes nothing (`run-board-sound-showing.ts` → `readied`), worker or none.
//
// Each sound the worker sends (`{ wrote, bytes, digest }`) is written through the page's store —
// memory, then IndexedDB — before the ask's `done` resolves its waiters, so the board finds it at
// once. Bytes of another digest than the page's are refused and the worker dropped: a sound must never
// be kept under a name its bytes were not made by. A worker that cannot serve — one that throws as it
// is made, a script that does not load, an error, a refused digest — fails what was asked of it: what
// waited starts silent, and the next ask starts another worker.

// What of a browser's `Worker` the page uses.
interface WebWorker {
	postMessage: (message: unknown) => void
	terminate: () => void
	addEventListener: (
		type: 'message' | 'error' | 'messageerror',
		listener: (event: Event) => void,
	) => void
}

type Construct = (url: string) => WebWorker

// What the page hands the preparer: the worker bundle's address, and its `?stats` box.
interface PreparerPage {
	worker_url?: string | undefined
	stats?: { sound?: (line: () => string) => void } | undefined
}

// A sound the worker wrote, sent to the page.
interface Wrote {
	wrote: string
	bytes: Uint8Array
	digest: unknown
}

const book = run_board_sound_prepare_book
const STATS_LABEL = 'sound worker      '
// What the `?stats` box says of the worker: whether it was offered and started, when it loaded, its
// asks, the sounds it sent and those refused.
const counts = {
	is_offered: false,
	starts: 0,
	loaded_ms: undefined as number | undefined,
	asks: 0,
	written: 0,
	refused: 0,
}

function data_of(event: Event): unknown {
	return event instanceof MessageEvent ? event.data : undefined
}

// A worker's failures as an `error`: one its script could not load or threw, or a message it could not
// send. The browser is kept from reporting it again as uncaught. An error does not stop a worker: once
// the book has let it go, it is ended, as a refused one is, so no orphan stays alive.
function failing(worker: WebWorker, listener: (value: unknown) => void): void {
	for (const type of ['error', 'messageerror'] as const) {
		worker.addEventListener(type, (event) => {
			event.preventDefault()
			listener(event)
			worker.terminate()
		})
	}
}

// `worker` as the board's book hears a thread (`run-board-sound-prepare-listen.ts`); it has no `exit`.
function heard_of(worker: WebWorker): Listened {
	return {
		on: (event, listener) => {
			if (event === 'error') failing(worker, listener)
			if (event !== 'message') return
			worker.addEventListener('message', (message) => {
				listener(data_of(message))
			})
		},
	}
}

function is_wrote(value: unknown): value is Wrote {
	if (typeof value !== 'object' || value === null) return false

	return (
		typeof Reflect.get(value, 'wrote') === 'string' &&
		Reflect.get(value, 'bytes') instanceof Uint8Array
	)
}

// The worker `link` reaches gone and ended: its bytes were made by other code than the page's, so
// nothing more of it is taken; what it held fails, and the next ask starts another.
function refused(link: Link): void {
	counts.refused += 1
	book.gone(link)
	link.close()
}

// The worker's first message, its load's time from its start (`run-board-web-sound-worker.ts`).
function noted_load(value: unknown): void {
	const loaded_ms: unknown =
		typeof value === 'object' && value !== null ? Reflect.get(value, 'loaded_ms') : undefined

	if (typeof loaded_ms === 'number') counts.loaded_ms = loaded_ms
}

// A message of the worker's taken before the book hears it: its load noted, and a sound it sent
// written through the page's store — or refused, where its digest is not the page's.
function taken(link: Link, value: unknown): void {
	noted_load(value)
	if (!is_wrote(value)) return

	if (value.digest !== run_board_sound_wav.digest()) {
		refused(link)

		return
	}

	run_board_sound_store.write(value.wrote, value.bytes)
	counts.written += 1
}

// A worker started on `url`, given the page's sources digest first, and heard by the board's book. One
// `construct` cannot make throws, and the book fails the ask that started it
// (`run-board-sound-prepare-book.ts` → `linked`); one whose script does not load within the book's
// `SILENCE_MS` is taken as hung, closed, and what it held fails.
function started(url: string, construct: Construct): Link {
	const worker = construct(url)

	counts.starts += 1
	const link: Link = {
		post: (message) => {
			counts.asks += 1
			worker.postMessage(message)
		},
		close: () => {
			worker.terminate()
		},
	}

	run_board_sound_prepare_listen.listened(heard_of(worker), link, (value) => {
		taken(link, value)
	})
	worker.postMessage({ digest: run_board_sound_wav.digest() })

	return link
}

// The book's silence deadline on the page's own timer.
function timer(fire: () => void, after_ms: number): () => void {
	const id = setTimeout(fire, after_ms)

	return () => {
		clearTimeout(id)
	}
}

// A worker that serves: not started yet, loading, or loaded in its time.
function serving(): string {
	if (counts.starts === 0) return 'not started'

	return counts.loaded_ms === undefined ? 'loading' : `loaded in ${counts.loaded_ms.toFixed(0)} ms`
}

// Where the worker stands, as the `?stats` box says it: none where none is served.
function standing(): string {
	return counts.is_offered ? serving() : 'none'
}

// The `?stats` line: the worker's standing, its asks, the sounds it sent and those refused.
function stats_line(): string {
	return `${STATS_LABEL}${standing()}  asks ${String(counts.asks)}  sent ${String(counts.written)}  refused ${String(counts.refused)}`
}

// The `?stats` box given the worker's line; none without `?stats`.
function told(page: PreparerPage): void {
	page.stats?.sound?.(stats_line)
}

// A browser's own `Worker`; none where it has none.
function native(): Construct | undefined {
	if (typeof Worker !== 'function') return undefined

	return (url) => new Worker(url)
}

// The page's preparer offered to the board's book where a worker bundle is served and the browser can
// start a worker; none otherwise, and every ask fails: the page plays only what its store holds, and
// synthesizes nothing. The `?stats` box is given its line either way. The worker starts as the page
// loads (`book.ahead`), so a sound-on start fetches no worker script between the gesture and the first
// frame (`.claude/skills/board-theme/serve-design.md` → "Start").
function offer(page: PreparerPage, construct: Construct | undefined = native()): void {
	told(page)
	const url = page.worker_url

	if (url === undefined || construct === undefined) return
	counts.is_offered = true
	book.offer(() => started(url, construct), timer)
	book.ahead()
}

const run_board_web_sound_prepare = { offer, stats_line }

export { run_board_web_sound_prepare, type Construct, type PreparerPage, type WebWorker }
