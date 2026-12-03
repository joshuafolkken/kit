// The board's side of its sound preparer (`run-board-sound-prepare-thread.ts`), with nothing of Node's,
// so a browser's board reads it too and finds no preparer. It keeps one entry per theme the board has
// asked for and the preparer has not answered yet, and nothing else: empty once every asked theme is
// answered. Each theme's status moves by `step` alone:
//
//   missing ─ask→ queued ─start→ in_flight ─done→ ready
//                  │  ↑ask (to the front)      └─fail / gone→ failed
//                  └─gone→ failed                  ↑ask (attached, nothing posted)
//
// A theme queued or in flight is never asked again: a second ask moves a queued one to the front of the
// preparer's queue and attaches to the production there, so a theme is produced once at a time across
// every requester. `ready` and `failed` leave no entry: a later ask starts afresh, so a failed theme is
// retried by the next request. The preparer is started by the first ask while none runs, and closed by
// the board once it says it is idle with no entry left (`heard`), so no ask is lost to a thread ending.

type Status = 'missing' | 'queued' | 'in_flight' | 'ready' | 'failed'
type Outcome = 'ready' | 'failed'
type Event = 'ask' | 'start' | 'done' | 'fail' | 'gone'
// A part of a theme whose length the screen sets, asked for with the theme (`run-board-sound-score.ts`).
type PartAsk = readonly [name: 'opening' | 'ending', ms: number]

// Each status's moves; an event a status has no move for leaves it as it is.
const MOVES: Readonly<Record<Status, Partial<Record<Event, Status>>>> = {
	missing: { ask: 'queued' },
	queued: { start: 'in_flight', gone: 'failed' },
	in_flight: { done: 'ready', fail: 'failed', gone: 'failed' },
	ready: { ask: 'queued' },
	failed: { ask: 'queued' },
}

// The moves a preparer reports; `ask` and `gone` are the board's own.
const REPORTED: ReadonlySet<unknown> = new Set<Event>(['start', 'done', 'fail'])

function step(status: Status, event: Event): Status {
	return MOVES[status][event] ?? status
}

// A running preparer: how an ask reaches it and how it is closed.
interface Link {
	post: (message: unknown) => void
	close: () => void
}

interface Entry {
	status: Status
	waiters: Array<(outcome: Outcome) => void>
}

interface Book {
	entries: Map<string, Entry>
	link: Link | undefined
	start: (() => Link) | undefined
	is_wanted: () => boolean
}

const book: Book = {
	entries: new Map(),
	link: undefined,
	start: undefined,
	is_wanted: () => false,
}

// How this board starts a preparer; none on a board without one (a browser, a server, a test).
function offer(start: (() => Link) | undefined): void {
	book.start = start
}

// Whether the board wants sounds prepared now: its sound switch is on.
function want(is_wanted: () => boolean): void {
	book.is_wanted = is_wanted
}

function can_prepare(): boolean {
	return book.start !== undefined
}

function linked(): Link | undefined {
	book.link ??= book.start?.()

	return book.link
}

function status_of(theme: string): Status {
	return book.entries.get(theme)?.status ?? 'missing'
}

// The ask posted where the status calls for it: a new or a queued theme (to the front), or new parts.
function is_posted(status: Status, parts: ReadonlyArray<PartAsk>): boolean {
	return status !== 'in_flight' || parts.length > 0
}

// `theme` asked for, with any of its parts: settles as the preparer answers, failed at once where none
// can be started.
async function ask(theme: string, parts: ReadonlyArray<PartAsk> = []): Promise<Outcome> {
	const link = linked()

	if (link === undefined) return 'failed'
	const entry = book.entries.get(theme) ?? { status: 'missing', waiters: [] }
	const was = entry.status

	entry.status = step(was, 'ask')
	book.entries.set(theme, entry)
	if (is_posted(was, parts)) link.post({ theme, parts })

	return await new Promise<Outcome>((resolve) => {
		entry.waiters.push(resolve)
	})
}

// The entry of `theme` answered: its waiters told, the entry gone.
function answered(theme: string, outcome: Outcome): void {
	const entry = book.entries.get(theme)

	book.entries.delete(theme)
	const waiters = entry?.waiters ?? []

	for (const resolve of waiters) resolve(outcome)
}

// A theme's move the preparer reports; one the board never asked for (a sweep) leaves no entry.
function moved(theme: string, event: Event): void {
	const entry = book.entries.get(theme)

	if (entry === undefined) return
	entry.status = step(entry.status, event)
	if (entry.status === 'ready' || entry.status === 'failed') answered(theme, entry.status)
}

// The preparer gone: every theme it held failed, so its showing stops waiting; the next ask starts one.
// A thread closed earlier ends after the board started its successor: its end is not the current one's.
function gone(link: Link): void {
	if (link !== book.link) return
	book.link = undefined
	// Deleting the entry being visited leaves a map's iteration whole.
	for (const theme of book.entries.keys()) moved(theme, 'gone')
}

// The current preparer cannot serve the board: its code names its sounds by another sources digest
// than the board's (a source file changed on disk since the board started), or its thread could not
// run (`run-board-sound-prepare-thread.ts` → `listened`). It wrote nothing, and the board drops it for
// good, so every showing renders on the board's own thread as a board with no preparer does.
function dropped(link: Link): void {
	if (link !== book.link) return
	book.start = undefined
	gone(link)
}

// The preparer idle: closed where the board holds no entry, else left to answer the asks on their way.
function idle(): void {
	if (book.entries.size > 0) return
	book.link?.close()
	book.link = undefined
}

// The preparer started to sweep every theme where the board wants sounds and none runs.
function sweep(): void {
	if (book.link === undefined && book.is_wanted()) linked()
}

function is_event(value: unknown): value is Event {
	return REPORTED.has(value)
}

// The theme and move a preparer's message reports; none for another message.
function move_of(message: object): { theme: string; event: Event } | undefined {
	const { theme, event } = message as Partial<Record<'theme' | 'event', unknown>>

	return typeof theme === 'string' && is_event(event) ? { theme, event } : undefined
}

// `value` as a message of the current preparer; none from another, or for a value no message.
function current(link: Link, value: unknown): object | undefined {
	if (link !== book.link) return undefined

	return typeof value === 'object' && value !== null ? value : undefined
}

// A message from the preparer `link` started, heard only while it is the current one: a theme's move,
// its idling, or its digest mismatch.
function heard(link: Link, value: unknown): void {
	const message = current(link, value)

	if (message === undefined) return
	if ('mismatch' in message) dropped(link)
	if ('idle' in message) idle()
	const move = move_of(message)

	if (move !== undefined) moved(move.theme, move.event)
}

// Whether the book holds no entry and no preparer runs.
function is_empty(): boolean {
	return book.entries.size === 0 && book.link === undefined
}

// The book as a new board finds it: for tests.
function reset(): void {
	book.entries.clear()
	book.link = undefined
	book.start = undefined
	book.is_wanted = () => false
}

const run_board_sound_prepare_book = {
	ask,
	can_prepare,
	dropped,
	gone,
	heard,
	is_empty,
	offer,
	reset,
	status_of,
	step,
	sweep,
	want,
}

export { run_board_sound_prepare_book, type Link, type Outcome, type PartAsk, type Status }
