import { cli_flags } from '#scripts/lib/cli-flags'
import { backlog_triage_adopt, type AdoptRead, type AdoptRequest } from './backlog-triage-adopt'

// `josh backlog:triage --adopt-all <N>:<k>[,<N>:<k>…] --reason <text>` — a person's one reply adopting
// several parks at once (joshuafolkken/kit#9485): each pair is `--apply <N> --adopt <k>`'s adopt.
//
// **Every pair is read before any is written**: one refused pair — a malformed pair, an issue named
// twice, or a read `--adopt` refuses — refuses the whole reply and nothing is written. A write failing
// after the reads passed stops there and names the pair; the pairs before it stay adopted. An option
// needing the parent's own action (`--done`) is refused here: take it with `--adopt` alone.

const FLAG = '--adopt-all'
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const PAIR_SHAPE = /^(?<issue>[1-9]\d*):(?<option>[1-9]\d*)$/u
const USAGE = 'Usage: josh backlog:triage --adopt-all <N>:<k>[,<N>:<k>…] --reason <text>'

const OPTIONS = { 'adopt-all': { type: 'string' }, reason: { type: 'string' } } as const

interface PairRead {
	request: AdoptRequest
	read: AdoptRead | { problem: string }
}

interface Flags {
	pairs: Array<string>
	reason: string
}

function flags_of(argv: ReadonlyArray<string>): Flags {
	const values = cli_flags.values_of(argv, OPTIONS)

	if (values === undefined) return { pairs: [], reason: '' }

	return { pairs: (values['adopt-all'] ?? '').split(','), reason: (values.reason ?? '').trim() }
}

function request_of(pair: string, reason: string): AdoptRequest | undefined {
	const { issue, option } = PAIR_SHAPE.exec(pair.trim())?.groups ?? {}

	if (issue === undefined || option === undefined) return undefined

	return { issue, option: Number(option), reason, done: '' }
}

// The requests when every pair parsed and no issue is named twice; `undefined` otherwise.
function distinct(
	requests: ReadonlyArray<AdoptRequest | undefined>,
): Array<AdoptRequest> | undefined {
	const named = requests.filter((request) => request !== undefined)
	const issues = new Set(named.map((request) => request.issue))
	const is_whole = named.length > 0 && named.length === requests.length

	return is_whole && issues.size === named.length ? named : undefined
}

// The pairs the reply names, or `undefined` for a malformed pair, an issue named twice or no reason.
function requests_of(argv: ReadonlyArray<string>): Array<AdoptRequest> | undefined {
	const { pairs, reason } = flags_of(argv)

	if (reason === '') return undefined

	return distinct(pairs.map((pair) => request_of(pair, reason)))
}

async function read_all(requests: ReadonlyArray<AdoptRequest>): Promise<Array<PairRead>> {
	return await Promise.all(
		requests.map(async (request) => ({
			request,
			read: await backlog_triage_adopt.read_of(request),
		})),
	)
}

function refused_all(reads: ReadonlyArray<PairRead>): boolean {
	const problems = reads.flatMap(({ request, read }) =>
		'problem' in read ? backlog_triage_adopt.refused(request.issue, read.problem) : [],
	)

	if (problems.length > 0) console.error(`${FLAG}: nothing was adopted`)

	return problems.length > 0
}

// Each read pair written in the reply's order, stopping at the first write that fails.
async function write_all(reads: ReadonlyArray<PairRead>, directory: string): Promise<number> {
	const [first, ...rest] = reads

	if (first === undefined) return SUCCESS_EXIT_CODE
	const { request, read } = first
	const code =
		'problem' in read
			? FAILURE_EXIT_CODE
			: await backlog_triage_adopt.apply_read(request, read, directory)

	return code === SUCCESS_EXIT_CODE ? await write_all(rest, directory) : code
}

async function run(argv: ReadonlyArray<string>, directory: string): Promise<number> {
	const requests = requests_of(argv)

	if (requests === undefined) {
		console.error(USAGE)

		return FAILURE_EXIT_CODE
	}

	const reads = await read_all(requests)

	return refused_all(reads) ? FAILURE_EXIT_CODE : await write_all(reads, directory)
}

const backlog_triage_adopt_all = { FLAG, run }

export { backlog_triage_adopt_all }
