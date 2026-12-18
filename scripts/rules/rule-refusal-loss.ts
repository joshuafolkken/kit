import { rule_value, type DatedLine } from './rule-value'

// What a delivered rule's refusals cost a run, in wall time and round trips (joshuafolkken/kit#9844).
// `rule:value` counts the runs a rule refused in; this reads how long each refusal held the run up, so
// a rule refusing often but cheaply reads apart from one refusing rarely but dearly.
//
// **A refusal's loss runs from the refusal to the issue of the next call that came back without
// failing** — the retry that got through. The round trips are the turns that issued a call in
// between, that retry's included. A call refused again, by this rule or another, or failing outright,
// keeps the loss open, so a refusal that takes two retries to get past costs both turns.
//
// **The next successful call stands in for "the same intent".** Nothing in a transcript ties a retry
// to the call it replaces, and the run does nothing else until the refused act is done in some form,
// so the first call that gets through is the run moving on.
//
// **A loss that spans input from outside the run is a wait, not a retry**: a person's prompt, another
// session's message or a background task's notice between the refusal and the retry means the run
// stood idle for something else, so the time is not what the refusal cost. `waited_ms` is that part
// of `lost_ms`; the rest is retry time.
//
// **A refusal no call recovered from** — the run ended first — counts in `refusals` and not in
// `recovered`, and adds no loss: its end is not in the record.

interface RefusalLoss {
	refusals: number
	recovered: number
	lost_ms: number
	waited_ms: number
	lost_trips: number
}

// One rule's refusals not yet recovered from: when the first landed, how many have since, the turns
// issued after it, the issue time of the latest call — the retry, if its result comes back clean —
// and whether input from outside the run has arrived since.
interface OpenLoss {
	from_ms: number
	refusals: number
	turns: Set<string>
	retry_ms: number | undefined
	is_waited: boolean
}

interface Walk {
	open: Map<string, OpenLoss>
	losses: Map<string, RefusalLoss>
}

function blank_loss(): RefusalLoss {
	return { refusals: 0, recovered: 0, lost_ms: 0, waited_ms: 0, lost_trips: 0 }
}

function loss_of(losses: Map<string, RefusalLoss>, id: string): RefusalLoss {
	const found = losses.get(id) ?? blank_loss()

	losses.set(id, found)

	return found
}

function note_calls(walk: Walk, entry: DatedLine, key: string): void {
	if (entry.calls.length === 0) return

	for (const open of walk.open.values()) {
		open.turns.add(key)
		open.retry_ms = entry.at_ms
	}
}

function note_outside_input(walk: Walk, entry: DatedLine): void {
	if (!entry.is_outside_input) return

	for (const open of walk.open.values()) open.is_waited = true
}

function opened(at_ms: number): OpenLoss {
	return { from_ms: at_ms, refusals: 1, turns: new Set(), retry_ms: undefined, is_waited: false }
}

function note_refusal(walk: Walk, id: string, at_ms: number): void {
	loss_of(walk.losses, id).refusals += 1

	const open = walk.open.get(id)

	if (open === undefined) walk.open.set(id, opened(at_ms))
	else open.refusals += 1
}

// A failed result is a retry that did not get through, so no open loss closes on the call before it.
function note_errors(walk: Walk, entry: DatedLine): void {
	if (entry.errors.length === 0) return

	for (const open of walk.open.values()) open.retry_ms = undefined

	const ids = entry.errors
		.map((text) => rule_value.refused_id(text))
		.filter((id): id is string => id !== undefined)

	for (const id of ids) note_refusal(walk, id, entry.at_ms)
}

function close(walk: Walk, id: string, open: OpenLoss, retry_ms: number): void {
	const loss = loss_of(walk.losses, id)
	const lost_ms = retry_ms - open.from_ms

	loss.recovered += open.refusals
	loss.lost_ms += lost_ms
	if (open.is_waited) loss.waited_ms += lost_ms
	loss.lost_trips += open.turns.size
	walk.open.delete(id)
}

// A clean result closes every loss a call issued since its refusal is waiting on.
function note_successes(walk: Walk, entry: DatedLine): void {
	if (entry.successes === 0 || entry.errors.length > 0) return

	for (const [id, open] of walk.open) {
		if (open.retry_ms !== undefined) close(walk, id, open, open.retry_ms)
	}
}

// One run's losses by rule id, from its parsed timeline (`rule_value.timeline_of`).
function read_entries(entries: ReadonlyArray<DatedLine>): Map<string, RefusalLoss> {
	const walk: Walk = { open: new Map(), losses: new Map() }

	for (const [index, entry] of entries.entries()) {
		note_outside_input(walk, entry)
		note_calls(walk, entry, rule_value.turn_key(entry, index))
		note_errors(walk, entry)
		note_successes(walk, entry)
	}

	return walk.losses
}

function add_loss(total: RefusalLoss, loss: RefusalLoss): void {
	total.refusals += loss.refusals
	total.recovered += loss.recovered
	total.lost_ms += loss.lost_ms
	total.waited_ms += loss.waited_ms
	total.lost_trips += loss.lost_trips
}

// Every run's losses summed by rule id.
function sum(runs: Iterable<Iterable<[string, RefusalLoss]>>): Map<string, RefusalLoss> {
	const totals = new Map<string, RefusalLoss>()

	for (const run of runs) {
		for (const [id, loss] of run) add_loss(loss_of(totals, id), loss)
	}

	return totals
}

// The minutes a set of runs lost to refusals, every rule together — one lane's figure.
function lost_ms_of(runs: Iterable<ReadonlyArray<string>>): number {
	const losses = [...runs].map((texts) => read_entries(rule_value.timeline_of(texts)))

	let total = 0

	for (const loss of sum(losses).values()) total += loss.lost_ms

	return total
}

const MS_PER_SECOND = 1000
const SECONDS_PER_MINUTE = 60
const ID_GAP = '  '

function minutes_of(ms: number): string {
	return String(Math.round(ms / MS_PER_SECOND / SECONDS_PER_MINUTE))
}

function lost_text(loss: RefusalLoss): string {
	const retry = minutes_of(loss.lost_ms - loss.waited_ms)

	return `lost ${minutes_of(loss.lost_ms)} min (retry ${retry} / wait ${minutes_of(loss.waited_ms)})`
}

function per_refusal_text(loss: RefusalLoss): string {
	if (loss.recovered === 0) return 'per refusal -'

	const seconds = Math.round(loss.lost_ms / loss.recovered / MS_PER_SECOND)
	const trips = (loss.lost_trips / loss.recovered).toFixed(1)

	return `per refusal ${String(seconds)}s / ${trips} trips`
}

function line_of(id: string, loss: RefusalLoss, width: number): string {
	return [
		id.padEnd(width),
		`refused ${String(loss.refusals)}`,
		`recovered ${String(loss.recovered)}`,
		per_refusal_text(loss),
		lost_text(loss),
	].join(ID_GAP)
}

// The rules that refused, largest total loss first; `undefined` when none did.
function render(losses: ReadonlyMap<string, RefusalLoss>, width: number): string | undefined {
	const refused = [...losses].filter(([, loss]) => loss.refusals > 0)

	if (refused.length === 0) return undefined

	const lines = refused
		.toSorted(([, left], [, right]) => right.lost_ms - left.lost_ms)
		.map(([id, loss]) => line_of(id, loss, width))

	return [
		'refusal loss (refusal → next successful call; wait = spans a prompt or a notice), largest first:',
		...lines,
	].join('\n')
}

const rule_refusal_loss = { lost_ms_of, read_entries, render, sum }

export { rule_refusal_loss }
export type { RefusalLoss }
