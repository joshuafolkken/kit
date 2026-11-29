// joshuafolkken/kit#9182: `--serve <port> [--host <address>]` — the live board drawn in a browser
// (`run-board-serve.ts`) rather than on this terminal. The server listens on this machine alone unless
// `--host` names another address: a browser types the board's keys.

interface ServeOptions {
	port: number
	host: string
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
const LOCAL_HOST = '127.0.0.1'
const MAX_PORT = 65_535
const DIGITS = /^\d+$/u
const SERVE_USAGE = `${SERVE_FLAG} <port> [${HOST_FLAG} <address>]`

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

function options_of(port: number | undefined, host: string | undefined): ServeOptions | undefined {
	return port === undefined || host === undefined ? undefined : { port, host }
}

// Undefined where the flags are refused: a port that is none, a `--host` naming nothing, or a `--host`
// with no `--serve` to bind.
function split(argv: ReadonlyArray<string>): ServeChoice | undefined {
	const served = taken(argv, SERVE_FLAG)
	const hosted = taken(served.argv, HOST_FLAG)

	if (!served.is_named) return hosted.is_named ? undefined : { serve: undefined, argv: [...argv] }
	const serve = options_of(port_of(served.value), host_of(hosted))

	return serve === undefined ? undefined : { serve, argv: hosted.argv }
}

const run_board_serve_option = { HOST_FLAG, LOCAL_HOST, SERVE_FLAG, SERVE_USAGE, split }

export { run_board_serve_option }
export type { ServeOptions }
