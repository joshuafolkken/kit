#!/usr/bin/env tsx
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { local_route } from '#scripts/http/local-route'
import { json_value } from '#scripts/lib/json-value'
import type { RawData, WebSocket } from 'ws'

// `josh ws:local <url>` — joins a served board's socket on this machine as its page does, and prints
// what arrives (joshuafolkken/kit#9437). `http:local` reads a page with one GET; a socket needs this.
//
// **Loopback only, `draw` only.** The URL is the page's (`local_route.loopback_url`), so any other
// host is refused before a connection is made; the socket joins with the page's Origin and sends the
// one fixed `draw` that starts the rounds (`run-board-serve-seat.ts`) — there is no way to send more.

const ARGV_OFFSET = 2
const FAILURE_EXIT_CODE = 1
const SUCCESS_EXIT_CODE = 0
const USAGE = 'Usage: josh ws:local <url> [--seconds <n>] [--keys <key,key…>]'
const LIMITS =
	'Only a page on http://127.0.0.1, localhost or [::1] is joined; other hosts are refused. ' +
	'--seconds is above 0 and at most 60'
const DRAW_MESSAGE = JSON.stringify({ type: 'draw' })
const DEFAULT_SECONDS = 5
const MAX_SECONDS = 60
const MS_PER_SECOND = 1000
const KEY_SEPARATOR = ','
// Every printed line counts toward this, so a long read stays under the Bash output cap
// (`output-bounds.md`); the summary line is always printed.
const OUTPUT_BUDGET = 7000

interface Probe {
	readonly url: URL
	readonly seconds: number
	readonly keys: ReadonlyArray<string>
}

interface Reader {
	readonly started_ms: number
	readonly keys: ReadonlyArray<string>
	count: number
	printed_chars: number
	opened: boolean
}

interface Ending {
	readonly code: number
	readonly line: string
}

interface ParsedArguments {
	readonly values: { readonly seconds?: string | undefined; readonly keys?: string | undefined }
	readonly positionals: ReadonlyArray<string>
}

function parsed_args(argv: ReadonlyArray<string>): ParsedArguments | undefined {
	try {
		return parseArgs({
			args: [...argv],
			allowPositionals: true,
			strict: true,
			options: { seconds: { type: 'string' }, keys: { type: 'string' } },
		})
	} catch {
		return undefined
	}
}

function seconds_of(text: string | undefined): number | undefined {
	const seconds = text === undefined ? DEFAULT_SECONDS : Number(text)

	return seconds > 0 && seconds <= MAX_SECONDS ? seconds : undefined
}

function keys_of(text = ''): ReadonlyArray<string> {
	return text.split(KEY_SEPARATOR).filter((key) => key !== '')
}

function probe_of(argv: ReadonlyArray<string>): Probe | undefined {
	const parsed = parsed_args(argv)

	if (parsed?.positionals.length !== 1) return undefined

	const url = local_route.loopback_url(parsed.positionals[0])
	const seconds = seconds_of(parsed.values.seconds)

	if (url === undefined || seconds === undefined) return undefined

	return { url, seconds, keys: keys_of(parsed.values.keys) }
}

function socket_url(url: URL): string {
	return `ws://${url.host}${url.pathname}${url.search}`
}

// A hello, a stop or a pong names its `type`; a change carries only `seq` (`run-board-wire-message.ts`).
function kind_of(record: Readonly<Record<string, unknown>>): string {
	if (typeof record['type'] === 'string') return record['type']

	return typeof record['seq'] === 'number' ? `change seq ${String(record['seq'])}` : 'other'
}

function message_lines(
	label: string,
	text: string,
	keys: ReadonlyArray<string>,
): ReadonlyArray<string> {
	const value = json_value.parse_or_undefined(text)
	const record = json_value.is_record(value) ? value : {}
	const shape = Object.keys(record).join(KEY_SEPARATOR)
	const head = `${label} ${String(Buffer.byteLength(text))} bytes · ${kind_of(record)} · keys: ${shape}`
	const bodies = keys
		.filter((key) => Object.hasOwn(record, key))
		.flatMap((key) => local_route.body_lines(`  ${key}: ${JSON.stringify(record[key])}`))

	return [head, ...bodies]
}

function elapsed_ms(reader: Reader): string {
	return String(Date.now() - reader.started_ms)
}

function print_bounded(reader: Reader, lines: ReadonlyArray<string>): void {
	for (const line of lines) {
		reader.printed_chars += line.length + 1
		if (reader.printed_chars <= OUTPUT_BUDGET) console.info(line)
	}
}

function raw_text(data: RawData): string {
	if (Array.isArray(data)) return Buffer.concat(data).toString()

	return Buffer.from(new Uint8Array(data)).toString()
}

function on_open(socket: WebSocket, reader: Reader): void {
	reader.opened = true
	print_bounded(reader, [`open +${elapsed_ms(reader)}ms · sent ${DRAW_MESSAGE}`])
	socket.send(DRAW_MESSAGE)
}

function on_message(reader: Reader, data: RawData): void {
	reader.count += 1

	const label = `[${String(reader.count)}] +${elapsed_ms(reader)}ms`

	print_bounded(reader, message_lines(label, raw_text(data), reader.keys))
}

function closed_ending(reader: Reader, code: number): Ending {
	const line = `closed by the server (code ${String(code)})`

	return { code: reader.opened ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE, line }
}

function timed_ending(reader: Reader, seconds: number): Ending {
	if (reader.opened) return { code: SUCCESS_EXIT_CODE, line: `stopped after ${String(seconds)}s` }

	return { code: FAILURE_EXIT_CODE, line: `not connected within ${String(seconds)}s` }
}

// The timer is unref'd, so it never holds the process open once the socket is gone.
async function timed_out(reader: Reader, seconds: number): Promise<Ending> {
	await sleep(seconds * MS_PER_SECOND, undefined, { ref: false })

	return timed_ending(reader, seconds)
}

// The first of: the server closes, the socket fails, or the seconds run out. The error listener stays
// on, so an error after the ending (a terminated handshake) is not thrown.
async function ending_of(socket: WebSocket, reader: Reader, seconds: number): Promise<Ending> {
	const ended = new Promise<Ending>((resolve) => {
		socket.once('close', (code: number) => {
			resolve(closed_ending(reader, code))
		})
		socket.on('error', (error: Error) => {
			resolve({ code: FAILURE_EXIT_CODE, line: `failed: ${error.message}` })
		})
	})

	return await Promise.race([ended, timed_out(reader, seconds)])
}

function summary_line(reader: Reader): string {
	const clipped =
		reader.printed_chars > OUTPUT_BUDGET
			? ` · lines past ${String(OUTPUT_BUDGET)} characters not printed`
			: ''

	return `${String(reader.count)} messages in ${elapsed_ms(reader)}ms${clipped}`
}

function print_ending(target: string, ending: Ending, reader: Reader): void {
	if (ending.code === SUCCESS_EXIT_CODE) console.info(ending.line)
	else console.error(`ws:local ${target} ${ending.line}`)
	console.info(summary_line(reader))
}

// Joins with the page's Origin, as the browser does: the server refuses an Origin that is not its Host
// (`run-board-serve-host.ts`).
async function read_socket(probe: Probe): Promise<number> {
	const { WebSocket: SOCKET } = await import('ws')
	const target = socket_url(probe.url)
	const socket = new SOCKET(target, { origin: probe.url.origin })
	const reader: Reader = {
		started_ms: Date.now(),
		keys: probe.keys,
		count: 0,
		printed_chars: 0,
		opened: false,
	}

	socket.on('open', () => {
		on_open(socket, reader)
	})
	socket.on('message', (data: RawData) => {
		on_message(reader, data)
	})

	const ending = await ending_of(socket, reader, probe.seconds)

	socket.terminate()
	print_ending(target, ending, reader)

	return ending.code
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const probe = probe_of(argv)

	if (probe === undefined) {
		console.error(`${USAGE}\n${LIMITS}`)

		return FAILURE_EXIT_CODE
	}

	return await read_socket(probe)
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const ws_local_cli = { DRAW_MESSAGE, OUTPUT_BUDGET, run, main }

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(ARGV_OFFSET))

export { ws_local_cli }
