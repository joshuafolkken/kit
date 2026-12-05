#!/usr/bin/env tsx
import { fileURLToPath } from 'node:url'
import { timed_fetch } from '#scripts/lib/timed-fetch'

// `josh http:local <url>` — one GET to a server on this machine, in kit's own process
// (joshuafolkken/kit#9425). The egress row refuses `curl` and the scratch rule refuses `node <script>`,
// and `scratch:run` has no network, so an agent had no route to check a page it served itself.
//
// **Loopback only, GET only, no redirect.** Any other host is refused before a request is made, and a
// redirect is printed rather than followed, so a local server cannot send the request off the machine.

const ARGV_OFFSET = 2
const FAILURE_EXIT_CODE = 1
const SUCCESS_EXIT_CODE = 0
const USAGE = 'Usage: josh http:local <url>'
const LOOPBACK_ONLY =
	'Only http:// on 127.0.0.1, localhost or [::1] is fetched; other hosts are refused'
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]'])
const HTTP_PROTOCOL = 'http:'
// The body is printed up to this many characters, so a bundle does not flood the reader.
const BODY_PRINT_LIMIT = 4096

// The URL when it names a loopback host over plain HTTP, else undefined.
function loopback_url(word: string | undefined): URL | undefined {
	if (word === undefined || !URL.canParse(word)) return undefined

	const url = new URL(word)

	return url.protocol === HTTP_PROTOCOL && LOOPBACK_HOSTS.has(url.hostname) ? url : undefined
}

function body_lines(body: string): ReadonlyArray<string> {
	if (body.length <= BODY_PRINT_LIMIT) return [body]

	return [body.slice(0, BODY_PRINT_LIMIT), `… (${String(body.length)} characters in all)`]
}

function print_response(response: Response, body: string): void {
	const type = response.headers.get('content-type') ?? 'none'
	const location = response.headers.get('location')

	console.info(`HTTP ${String(response.status)} · content-type: ${type}`)
	if (location !== null) console.info(`location (not followed): ${location}`)

	for (const line of body_lines(body)) console.info(line)
}

async function get(url: URL): Promise<number> {
	try {
		const response = await timed_fetch(url.href, { redirect: 'manual' })

		print_response(response, await response.text())

		return response.ok ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE
	} catch (error: unknown) {
		console.error(`GET ${url.href} failed: ${String(error)}`)

		return FAILURE_EXIT_CODE
	}
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const url = argv.length === 1 ? loopback_url(argv[0]) : undefined

	if (url === undefined) {
		console.error(`${USAGE}\n${LOOPBACK_ONLY}`)

		return FAILURE_EXIT_CODE
	}

	return await get(url)
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const http_local_cli = { loopback_url, run, main }

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(ARGV_OFFSET))

export { http_local_cli }
