/// <reference lib="dom" />
import { run_board_sound_budget, type Kept } from '#scripts/run/board/sound/run-board-sound-budget'
import { run_board_sound_name } from '#scripts/run/board/sound/run-board-sound-name'

// The browser's store for the board's sound cache, in place of `run-board-sound-store.ts` where the
// view is bundled for one (`scripts/build/build-board-web.ts`): the cache above it
// (`run-board-sound-wav.ts`) is the terminal's own, so a sound is named, probed, rendered and reused
// alike; only where its WAV is kept differs. Here a sound's handle is a key (`KEY_PREFIX` and its
// name) the browser's player (`run-board-web-sound-player.ts`) asks back for its samples.
//
// **Kept across page loads in IndexedDB**, as a terminal keeps its files across restarts. The cache's
// callers are synchronous — a probe runs inside a frame — and IndexedDB is not, so the page reads the
// index of stored names before its board starts (`open`): whether a sound is there is then answered
// from memory. A stored sound's bytes are read the first time it is used, which the theme's
// preparation does ahead of its first play; a play that comes first waits for them
// (`when_loaded`). A rendered sound is kept in memory at once and written to IndexedDB after,
// never holding a frame.
//
// **Any failure falls back to memory alone**, silently: no IndexedDB (private browsing, blocked
// storage), a database that will not open, or not in time (`run-board-web-main.ts`), a quota
// exceeded, an evicted entry. The first failed write or read turns the database off for the page, so
// nothing retries in a loop; a sound it did not read by then is rendered.

const KEY_PREFIX = 'web-sound:'
const DATABASE = 'josh-run-board-sounds'
const VERSION = 1
// Each sound's last use and size (`Use`), by its name; and its WAV bytes, by its name.
const USES = 'uses'
const SOUNDS = 'sounds'
// The digest of the sources that render the sounds, built into the bundle (`build-board-web.ts`);
// the bundle and its digest are built together, so a sound's name changes with its code.
const SOURCES_DIGEST = process.env['JOSH_SOUND_SOURCES'] ?? 'none'
// A theme's primed samples' entry: its name, then its digest and extension.
const PRIMED = /^(?<primed>.+-primed)-[^-]+\.f64$/u
const PRIMED_EXTENSION = 'f64'

// A stored sound's last use and size. An entry an older bundle wrote holds its last use alone: its size
// reads as 0, so the size budget passes it over and it ages out (`prune`).
interface Use {
	used_ms: number
	bytes: number
}

interface State {
	database: IDBDatabase | undefined
	// Every stored sound's name, last use and size, read at `open`.
	uses: Map<string, Use>
	// The WAVs at hand: rendered on this page, or read from the database.
	bytes: Map<string, Uint8Array>
	loading: Map<string, Promise<void>>
	// The names whose use this page has recorded already.
	touched: Set<string>
}

const state: State = {
	database: undefined,
	uses: new Map(),
	bytes: new Map(),
	loading: new Map(),
	touched: new Set(),
}

function name_of(handle: string): string {
	return handle.slice(KEY_PREFIX.length)
}

// The database given up for this page: every sound then lives in memory alone.
function given_up(): void {
	state.database?.close()
	state.database = undefined
}

// A request's result, or undefined where it fails.
async function settled<T>(request: IDBRequest<T>): Promise<T | undefined> {
	return await new Promise((resolve) => {
		request.addEventListener('success', () => {
			resolve(request.result)
		})
		request.addEventListener('error', () => {
			resolve(undefined)
		})
	})
}

// What `change` answers of its read, write or delete in `stores`, the database given up where it
// fails; nothing where it fails at once or there is no database.
function changed<T>(
	stores: ReadonlyArray<string>,
	change: (transaction: IDBTransaction) => T,
): T | undefined {
	try {
		const transaction = state.database?.transaction([...stores], 'readwrite')

		if (transaction === undefined) return undefined
		transaction.addEventListener('error', given_up)
		transaction.addEventListener('abort', given_up)

		return change(transaction)
	} catch {
		given_up()

		return undefined
	}
}

function upgraded(database: IDBDatabase): void {
	if (!database.objectStoreNames.contains(USES)) database.createObjectStore(USES)
	if (!database.objectStoreNames.contains(SOUNDS)) database.createObjectStore(SOUNDS)
}

async function opened(): Promise<IDBDatabase | undefined> {
	const request = indexedDB.open(DATABASE, VERSION)

	request.addEventListener('upgradeneeded', () => {
		upgraded(request.result)
	})

	return await settled(request)
}

function is_use(value: unknown): value is Use {
	if (typeof value !== 'object' || value === null) return false

	return [Reflect.get(value, 'used_ms'), Reflect.get(value, 'bytes')].every(
		(field: unknown) => typeof field === 'number',
	)
}

function use_of(value: unknown): Use | undefined {
	if (typeof value === 'number') return { used_ms: value, bytes: 0 }

	return is_use(value) ? value : undefined
}

// A use recorded now of `wav`.
function use_now(wav: Uint8Array): Use {
	return { used_ms: Date.now(), bytes: wav.byteLength }
}

function indexed_one(name: unknown, value: unknown): void {
	const use = use_of(value)

	if (typeof name === 'string' && use !== undefined) state.uses.set(name, use)
}

// Every stored sound's name and last use read into memory.
async function indexed(database: IDBDatabase): Promise<void> {
	const store = database.transaction(USES).objectStore(USES)
	const [names = [], uses = []] = await Promise.all([
		settled(store.getAllKeys()),
		settled(store.getAll()),
	])

	for (const [index, name] of names.entries()) indexed_one(name, uses[index])
}

// A sound's handle within the browser's one scope.
function handle_of(_scope: string, file: string): string {
	return `${KEY_PREFIX}${file}`
}

// Whether a sound is at hand, or can still be read: once the database is given up, the index names
// sounds this page can no longer read.
function has(handle: string): boolean {
	const name = name_of(handle)

	return state.bytes.has(name) || (state.database !== undefined && state.uses.has(name))
}

// A stored sound's bytes, its last use recorded by the transaction that reads them: where they are
// gone — another page pruned them, the browser evicted them — its index entry is deleted instead, so
// no later page takes the sound for kept.
async function read_used(transaction: IDBTransaction, name: string): Promise<unknown> {
	const uses = transaction.objectStore(USES)
	const request: IDBRequest<unknown> = transaction.objectStore(SOUNDS).get(name)

	request.addEventListener('success', () => {
		if (request.result instanceof Uint8Array) uses.put(use_now(request.result), name)
		else uses.delete(name)
	})

	return await settled(request)
}

// A stored sound's bytes read into memory, once; a read that fails gives the database up. A sound
// whose bytes could not be read is rendered the next time it is resolved.
async function load(name: string): Promise<void> {
	const wav = await changed(
		[USES, SOUNDS],
		async (transaction) => await read_used(transaction, name),
	)

	if (wav instanceof Uint8Array) state.bytes.set(name, wav)
	else state.uses.delete(name)
}

async function loading(name: string): Promise<void> {
	const known = state.loading.get(name)

	if (known !== undefined) {
		await known

		return
	}

	const started = load(name)

	state.loading.set(name, started)

	await started
}

// Whether `name` is a theme's primed samples (`run-board-sound-prime.ts`) under this bundle's sources:
// `<palette>-primed`, then the digest `run-board-sound-wav.ts` → `stored_bytes` names them by. An older
// bundle's are left to the prune.
function is_current_primed(name: string): boolean {
	const primed = PRIMED.exec(name)?.groups?.['primed']

	if (primed === undefined) return false

	return (
		run_board_sound_name.file_name_of(primed, [primed], SOURCES_DIGEST, PRIMED_EXTENSION) === name
	)
}

// Every theme's primed samples this bundle stored, read into memory in the background, never awaited:
// a theme's first showing then reads its samples back instead of synthesizing them on the page's
// thread. A switch before they are read synthesizes them, as one without them does; an entry that is
// short or not samples is synthesized too (`run-board-sound-prime.ts` → `restored`). Each read records
// a use, as a real one does: samples the served bundle reads are in use and stay off the prune, while
// another bundle's, never read, still age out.
function preloaded(): void {
	for (const name of state.uses.keys()) {
		if (is_current_primed(name)) void loading(name)
	}
}

// The page's database opened and its index read, then every theme's primed samples this bundle stored
// read in the background (`preloaded`); none where IndexedDB is missing or refuses.
async function open(): Promise<void> {
	try {
		const database = await opened()

		if (database === undefined) return
		database.addEventListener('versionchange', given_up)
		state.database = database
		await indexed(database)
		preloaded()
	} catch {
		given_up()
	}
}

// A sound reused: its bytes read and its last use recorded (`load`), once a page; one rendered on
// this page had its use recorded as it was written.
function used(handle: string): void {
	const name = name_of(handle)

	state.touched.add(name)
	if (!state.bytes.has(name)) void loading(name)
}

// A rendered sound kept in memory now, and stored after.
function write(handle: string, wav: Uint8Array): void {
	const name = name_of(handle)

	state.bytes.set(name, wav)
	state.touched.add(name)
	changed([USES, SOUNDS], (transaction) => {
		transaction.objectStore(SOUNDS).put(wav, name)
		transaction.objectStore(USES).put(use_now(wav), name)
	})
}

// The first `bytes` of a sound at hand; none where it is not (its rate then reads as 0).
function head_of(handle: string, bytes: number): Uint8Array {
	return state.bytes.get(name_of(handle))?.subarray(0, bytes) ?? new Uint8Array(bytes)
}

// The entry `handle` names — a WAV, or a theme's primed samples — at hand; none where it is not yet
// read (`used` starts reading it).
function bytes_of(handle: string): Uint8Array | undefined {
	return state.bytes.get(name_of(handle))
}

// The moment the sound `key` names is at hand: at once, or once its bytes are read.
async function when_loaded(key: string): Promise<void> {
	await state.loading.get(name_of(key))
}

// Whether this page uses `name`: it played or wrote it, or is reading it (`preloaded`).
function in_use(name: string): boolean {
	return state.touched.has(name) || state.loading.has(name)
}

// Every stored sound as the size budget weighs it: one in use on this page counts as used now.
function weighed(now_ms: number): Array<Kept> {
	return [...state.uses].map(([name, use]) => ({
		name,
		bytes: use.bytes,
		used_ms: in_use(name) ? now_ms : use.used_ms,
	}))
}

// `names` dropped from the index in memory; the same names.
function forgotten(names: Array<string>): Array<string> {
	for (const name of names) state.uses.delete(name)

	return names
}

// The stored sounds no board has used for a while deleted (`run-board-sound-name.ts`), then the least
// recently used past `max_bytes` (`run-board-sound-budget.ts`) — the terminal's rules — off the frame
// path; a sound in use on this page is kept.
function prune(now_ms = Date.now(), max_bytes = run_board_sound_budget.MAX_BYTES): void {
	const stale = forgotten(
		[...state.uses]
			.filter(([name, use]) => !in_use(name) && run_board_sound_name.is_stale(use.used_ms, now_ms))
			.map(([name]) => name),
	)
	const cut = forgotten(run_board_sound_budget.over_budget(weighed(now_ms), now_ms, max_bytes))

	changed([USES, SOUNDS], (transaction) => {
		for (const name of [...stale, ...cut]) {
			transaction.objectStore(USES).delete(name)
			transaction.objectStore(SOUNDS).delete(name)
		}
	})
}

const run_board_sound_store = {
	handle_of,
	has,
	head_of,
	// A sound resolved earlier is still kept while the store has it; its use is recorded once a page.
	is_kept: has,
	open,
	prune,
	scope: (): string => '',
	bytes_of,
	sources_digest: (): string => SOURCES_DIGEST,
	used,
	when_loaded,
	write,
}

export { run_board_sound_store }
