// joshuafolkken/kit#9182: `--serve <port> [--host <address>] [--allow-host <name>]…` — the live board
// drawn in a browser (`run-board-serve.ts`) rather than on this terminal. The server listens on this
// machine alone unless `--host` names another address, and answers only the names it allows
// (`run-board-serve-host.ts`); `--allow-host` adds one, `*.example.com` any name under it.

interface ServeOptions {
	port: number
	host: string
	allow_hosts: ReadonlyArray<string>
}

interface Gathered {
	values: Array<string>
	argv: Array<string>
}

// The serving asked for — none without `--serve` — and the arguments left without its flags.
interface ServeChoice {
	serve: ServeOptions | undefined
	argv: Array<string>
}

interface Taken {
	is_named: boolean
	value: string | undefined
	argv: Array<string>
}

const SERVE_FLAG = '--serve'
const HOST_FLAG = '--host'
const ALLOW_HOST_FLAG = '--allow-host'
const LOCAL_HOST = '127.0.0.1'
const MAX_PORT = 65_535
const DIGITS = /^\d+$/u
const WILDCARD = '*'
const WILDCARD_NAME = /^\*\.[^*]+$/u

// `<flag> <value>` taken out of the arguments; a flag that ends them carries no value.
function taken(argv: ReadonlyArray<string>, flag: string): Taken {
	const at = argv.indexOf(flag)

	if (at === -1) return { is_named: false, value: undefined, argv: [...argv] }

	return {
		is_named: true,
		value: argv[at + 1],
		argv: argv.filter((_, index) => index !== at && index !== at + 1),
	}
}

// Every `<flag> <value>` taken out, in order; a flag that ends the arguments carries `''`.
function gathered(argv: ReadonlyArray<string>, flag: string): Gathered {
	const found = taken(argv, flag)

	if (!found.is_named) return { values: [], argv: found.argv }
	const rest = gathered(found.argv, flag)

	return { values: [found.value ?? '', ...rest.values], argv: rest.argv }
}

// Port `0` asks the system for a free one.
function port_of(text: string | undefined): number | undefined {
	if (text === undefined || !DIGITS.test(text)) return undefined
	const port = Number(text)

	return port <= MAX_PORT ? port : undefined
}

// The address `--host` names, this machine's own without the flag; none for a flag that names nothing.
function host_of(hosted: Taken): string | undefined {
	if (!hosted.is_named) return LOCAL_HOST

	return hosted.value === '' ? undefined : hosted.value
}

// An exact name, or `*.` and a non-empty suffix; `*` anywhere else (`*`, `*foo`, `*.`) is refused.
function is_allowed_name(name: string): boolean {
	return name !== '' && (!name.includes(WILDCARD) || WILDCARD_NAME.test(name))
}

// The names `--allow-host` gives; none where one of them is no name.
function allow_hosts_of(allowed: Gathered): ReadonlyArray<string> | undefined {
	return allowed.values.every((name) => is_allowed_name(name)) ? allowed.values : undefined
}

function options_of(
	port: number | undefined,
	host: string | undefined,
	allow_hosts: ReadonlyArray<string> | undefined,
): ServeOptions | undefined {
	if (port === undefined || host === undefined || allow_hosts === undefined) return undefined

	return { port, host, allow_hosts }
}

// A serving flag other than `--serve` itself was given.
function is_serving_named(hosted: Taken, allowed: Gathered): boolean {
	return hosted.is_named || allowed.values.length > 0
}

// Undefined where the flags are refused: a port that is none, a `--host` or `--allow-host` naming
// nothing, or either with no `--serve` to bind.
function split(argv: ReadonlyArray<string>): ServeChoice | undefined {
	const served = taken(argv, SERVE_FLAG)
	const hosted = taken(served.argv, HOST_FLAG)
	const allowed = gathered(hosted.argv, ALLOW_HOST_FLAG)

	if (!served.is_named) {
		return is_serving_named(hosted, allowed) ? undefined : { serve: undefined, argv: [...argv] }
	}

	const serve = options_of(port_of(served.value), host_of(hosted), allow_hosts_of(allowed))

	return serve === undefined ? undefined : { serve, argv: allowed.argv }
}

const run_board_serve_option = { ALLOW_HOST_FLAG, HOST_FLAG, LOCAL_HOST, SERVE_FLAG, split }

export { run_board_serve_option }
export type { ServeOptions }
