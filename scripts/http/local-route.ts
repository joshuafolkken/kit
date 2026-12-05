// What `josh http:local` and `josh ws:local` share: the loopback test their URL passes before any
// connection, and the cap on a printed body. Kept apart from both CLIs, which carry a main guard.

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]'])
const HTTP_PROTOCOL = 'http:'
// A body is printed up to this many characters, so a bundle does not flood the reader.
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

const local_route = { loopback_url, body_lines }

export { local_route }
