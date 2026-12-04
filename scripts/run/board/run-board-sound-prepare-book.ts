import { run_board_sound_prepare_ask, type Ask } from './run-board-sound-prepare-ask'

// The board's side of its sound preparer (`run-board-sound-prepare-thread.ts`, a browser's
// `run-board-web-sound-prepare.ts`), with nothing of Node's, so a browser's board reads it too. It keeps one entry per ask the board has
// made and the preparer has not answered yet (`run-board-sound-prepare-ask.ts`: a theme, a part, or one
// event's sound, each by its id), and nothing else: empty once every ask is answered. Each ask's status
// moves by `step` alone:
//
//   missing ─ask→ queued ─start→ in_flight ─done→ ready
//                  │  ↑ask (to the front)      └─fail / gone→ failed
//                  └─gone→ failed                  ↑ask (attached, nothing posted)
//
// An ask queued or in flight is never posted again but to move a queued one to the front of the
// preparer's queue; a second asker attaches to the production there, so each sound is produced once at
// a time across every requester, and a production answers only the ask it was made for. `ready` and
// `failed` leave no entry: a later ask starts afresh, so a failed one is retried by the next request.
// The preparer is started by the first ask while none runs. A board that wants sounds keeps it once it
// is idle, so an effect waiting on a sound is answered without a thread's start; one holding more than
// `RECYCLE_BYTES` at its idle is closed and a fresh one started at once, and the board closes it as it
// leaves (`close`). A board that wants none closes it at its idle with no entry left (`heard`), so no
// ask is lost to a thread ending. A preparer that holds an entry and says nothing for `SILENCE_MS` is
// taken as hung (`watched`): what it held fails, so nothing waits on it for good, and the next ask
// starts another.

type Status = 'missing' | 'queued' | 'in_flight' | 'ready' | 'failed'
type Outcome = 'ready' | 'failed'
type Event = 'ask' | 'start' | 'done' | 'fail' | 'gone' | 'silent'

// Each status's moves; an event a status has no move for leaves it as it is.
const MOVES: Readonly<Record<Status, Partial<Record<Event, Status>>>> = {
	missing: { ask: 'queued' },
	queued: { start: 'in_flight', gone: 'failed', silent: 'failed' },
	in_flight: { done: 'ready', fail: 'failed', gone: 'failed', silent: 'failed' },
	ready: { ask: 'queued' },
	failed: { ask: 'queued' },
}

// The moves a preparer reports; `ask`, `gone` and `silent` are the board's own.
const REPORTED: ReadonlySet<unknown> = new Set<Event>(['start', 'done', 'fail'])
// The longest a preparer holding an entry may say nothing before it is taken as hung. It says something
// at each sound it renders, and through a long render at a beat (`run-board-sound-beat.ts`), so this
// bounds the beat's gap, not a render's or a theme's.
const SILENCE_MS = 5000
const BYTES_PER_MB = 1_048_576
// The most a kept preparer may hold at its idle — its heap's physical pages and its external memory
// (`run-board-sound-prepare-loop.ts` → `held_bytes`) — before it is closed and a fresh one started:
// about twice what one holds having rendered nothing; a render leaves far more, which V8 never gives
// back while the thread idles (`docs/josh-commands-board.md`).
const RECYCLE_MB = 48
const RECYCLE_BYTES = RECYCLE_MB * BYTES_PER_MB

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

// How the board waits on its preparer's silence: `fire` called once `ms` pass, unless the cancel it
// returns is called first. A live board's never keeps its process alive (`run-board-sound-prepare-thread.ts`).
type Timer = (fire: () => void, ms: number) => () => void

interface Book {
	entries: Map<string, Entry>
	link: Link | undefined
	start: (() => Link) | undefined
	is_wanted: () => boolean
	timer: Timer | undefined
	// Cancels the silence deadline running; none while none runs.
	deadline: (() => void) | undefined
	// Whether the current preparer has produced anything since it started: a render, or an ask
	// answered (`idle`).
	has_produced: boolean
}

const book: Book = {
	entries: new Map(),
	link: undefined,
	start: undefined,
	is_wanted: () => false,
	timer: undefined,
	deadline: undefined,
	has_produced: false,
}

// How this board starts a preparer, and the timer its silence is measured by; none on a board without
// one (a browser with no worker, a server, a test's), whose every ask fails at once.
function offer(start: (() => Link) | undefined, timer?: Timer): void {
	book.start = start
	book.timer = timer
}

// Whether the board wants sounds prepared now: its sound switch is on.
function want(is_wanted: () => boolean): void {
	book.is_wanted = is_wanted
}

function can_prepare(): boolean {
	return book.start !== undefined
}

// A preparer started: none where the board offers none, or where starting it throws — a thread or a
// browser's worker that cannot be made — so the ask that started it fails, and the next starts another.
function started_link(): Link | undefined {
	try {
		return book.start?.()
	} catch {
		return undefined
	}
}

function linked(): Link | undefined {
	if (book.link !== undefined) return book.link
	book.link = started_link()
	book.has_produced = false

	return book.link
}

// A preparer started ahead of any ask, where none runs and the board offers one: a sound-on start
// (`run-board-live-sound.ts` → `ready`), the sound switched on (`run-board-keys.ts` → `switched_on`),
// and a showing begun (`run-board-sound-showing.ts` → `begun`) start it, so an effect's first ask is
// answered by a loaded thread rather
// than wait out its start. It holds no entry, so no silence is watched; it idles as one that answered
// every ask, and is kept while the board wants sounds.
function ahead(): void {
	linked()
}

function status_of(id: string): Status {
	return book.entries.get(id)?.status ?? 'missing'
}

// The entry `id` answered: its waiters told, the entry gone.
function answered(id: string, outcome: Outcome): void {
	const entry = book.entries.get(id)

	book.entries.delete(id)
	const waiters = entry?.waiters ?? []

	for (const resolve of waiters) resolve(outcome)
}

// An ask's move the preparer reports; one the board holds no entry for (one answered already) does
// nothing.
function moved(id: string, event: Event): void {
	const entry = book.entries.get(id)

	if (entry === undefined) return
	entry.status = step(entry.status, event)
	if (entry.status === 'ready' || entry.status === 'failed') answered(id, entry.status)
}

// The silence deadline running cancelled.
function cancelled(): void {
	book.deadline?.()
	book.deadline = undefined
}

// Every entry the preparer held moved by `event` — to failed — and the silence deadline cancelled.
function failed_all(event: 'gone' | 'silent'): void {
	// Deleting the entry being visited leaves a map's iteration whole.
	for (const id of book.entries.keys()) moved(id, event)
	cancelled()
}

// The preparer `link` said nothing for `SILENCE_MS` while it held an entry: taken as hung, it is closed
// and let go — a thread stuck in a render never reads the close, and holds no process open — and what it
// held fails, so the next ask starts another. The deadline of a preparer no longer current does nothing.
function silent(link: Link): void {
	if (link !== book.link) return
	book.deadline = undefined
	book.link = undefined
	link.close()
	failed_all('silent')
}

// A silence deadline for `link`, where it holds an entry and the board has a timer; none otherwise.
function deadline_of(link: Link | undefined, timer: Timer | undefined): (() => void) | undefined {
	if (link === undefined || timer === undefined || book.entries.size === 0) return undefined

	return timer(() => {
		silent(link)
	}, SILENCE_MS)
}

// The silence deadline started afresh where the current preparer holds an entry, else cancelled: each
// message heard from it starts it again (`heard`), and the first entry it holds starts it (`ask`, which
// leaves one running as it is: `is_reset` false).
function watched(is_reset = true): void {
	if (!is_reset && book.deadline !== undefined) return
	cancelled()
	book.deadline = deadline_of(book.link, book.timer)
}

// Whether an ask is posted: a new one, or a theme queued again, which moves it to the front; never one
// in flight, nor a single sound queued already, which keeps its place among the single ones.
function is_posted(was: Status, message: Ask): boolean {
	if (was === 'in_flight') return false

	return was !== 'queued' || !run_board_sound_prepare_ask.is_single(message)
}

// `asked` of the preparer — a theme's name asks for its first-showing sounds: settles as the preparer
// answers that ask, failed at once where none can be started.
async function ask(asked: Ask | string): Promise<Outcome> {
	const link = linked()

	if (link === undefined) return 'failed'
	const message = typeof asked === 'string' ? run_board_sound_prepare_ask.theme_ask(asked) : asked
	const entry = book.entries.get(message.id) ?? { status: 'missing', waiters: [] }
	const was = entry.status

	entry.status = step(was, 'ask')
	book.entries.set(message.id, entry)
	if (is_posted(was, message)) link.post(message)
	// Silence counts from the first entry the preparer holds; a later ask does not put it off.
	watched(false)

	return await new Promise<Outcome>((resolve) => {
		entry.waiters.push(resolve)
	})
}

// The preparer gone: every ask it held failed, so nothing waits on it; the next ask starts one. A thread
// closed earlier — at its idle, or recycled — ends after the board started its successor: its end is
// not the current one's.
function gone(link: Link): void {
	if (link !== book.link) return
	book.link = undefined
	failed_all('gone')
}

// The current preparer closed and let go: its late messages and its end are another's from here on.
// The board leaving closes it so.
function closed(): void {
	cancelled()
	book.link?.close()
	book.link = undefined
}

// Whether an idle preparer holding `bytes` is kept: it holds no more than `RECYCLE_BYTES`, or has
// produced nothing since it started — a fresh one replaced would be no smaller, so never in a loop.
function is_kept(bytes: number): boolean {
	return bytes <= RECYCLE_BYTES || !book.has_produced
}

// The preparer idle, holding `bytes`: left to answer the asks on their way where the board holds an
// entry; else kept where the board wants sounds — closed and a fresh one started at once where it holds
// more than `RECYCLE_BYTES` having produced something, which is no failure and tells nothing — and
// closed where it wants none.
function idle(bytes: number): void {
	if (book.entries.size > 0) return
	if (book.is_wanted() && is_kept(bytes)) return
	closed()
	if (book.is_wanted()) linked()
}

function is_event(value: unknown): value is Event {
	return REPORTED.has(value)
}

// The ask and move a preparer's message reports — by the ask's id, a sweep's by its theme; none for
// another message.
function move_of(message: object): { id: string; event: Event } | undefined {
	const { id, theme, event } = message as Partial<Record<'id' | 'theme' | 'event', unknown>>
	const key = id ?? theme

	return typeof key === 'string' && is_event(event) ? { id: key, event } : undefined
}

// The bytes an idle preparer says it holds; none said, none held.
function held_bytes(message: object): number {
	const { held_bytes: bytes } = message as Partial<Record<'held_bytes', unknown>>

	return typeof bytes === 'number' ? bytes : 0
}

// Whether a preparer's message tells it produced something: a render, or an ask's end.
function is_production(message: object, event: Event | undefined): boolean {
	return 'rendered' in message || event === 'done' || event === 'fail'
}

// The ask's move a current preparer's message reports, and whether it produced something.
function noted(message: object): void {
	const move = move_of(message)

	book.has_produced ||= is_production(message, move?.event)
	if (move !== undefined) moved(move.id, move.event)
}

// `value` as a message of the current preparer; none from another, or for a value no message.
function current(link: Link, value: unknown): object | undefined {
	if (link !== book.link) return undefined

	return typeof value === 'object' && value !== null ? value : undefined
}

// A message from the preparer `link` started, heard only while it is the current one: an ask's move,
// its idling, or its digest mismatch — its code names its sounds by another sources digest than the
// board's (a source file changed on disk since the board started): it wrote nothing, and is gone as a
// thread that ended is, what it held failed and the next ask starting another.
function heard(link: Link, value: unknown): void {
	const message = current(link, value)

	if (message === undefined) return
	if ('mismatch' in message) gone(link)
	noted(message)
	if ('idle' in message) idle(held_bytes(message))
	watched()
}

// Whether the book holds no entry and no preparer runs.
function is_empty(): boolean {
	return book.entries.size === 0 && book.link === undefined
}

// The book as a new board finds it: for tests.
function reset(): void {
	book.deadline?.()
	book.deadline = undefined
	book.timer = undefined
	book.entries.clear()
	book.link = undefined
	book.start = undefined
	book.is_wanted = () => false
	book.has_produced = false
}

const run_board_sound_prepare_book = {
	RECYCLE_BYTES,
	SILENCE_MS,
	ahead,
	ask,
	can_prepare,
	close: closed,
	gone,
	heard,
	is_empty,
	offer,
	reset,
	status_of,
	step,
	want,
}

export { run_board_sound_prepare_book, type Link, type Outcome, type Status, type Timer }

export { type PartAsk } from './run-board-sound-prepare-ask'
