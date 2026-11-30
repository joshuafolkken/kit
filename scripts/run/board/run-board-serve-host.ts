import type { ServeOptions } from './run-board-serve-option'

// joshuafolkken/kit#9232: a served board answers only a request whose `Host` names it — this machine's
// own names, the address `--host` binds, or a name `--allow-host` gives. A page whose name an attacker
// points at this machine (DNS rebinding) names its own site in `Host` and is refused, though `Origin`
// and `Host` then agree. Each request is judged on its own; the server keeps nothing per client.

// The names always served. A name under `trycloudflare.com` resolves only to Cloudflare, so a request
// that carries one reaches this server only through a tunnel the board's owner started; rebinding
// needs a name whose DNS the attacker controls.
const DEFAULT_ALLOWED_HOSTS: ReadonlyArray<string> = [
	'127.0.0.1',
	'localhost',
	'[::1]',
	'*.trycloudflare.com',
]

const WILDCARD_PREFIX = '*.'
const IPV6_SEPARATOR = ':'
const IPV6_OPEN = '['
const PORT_SUFFIX = /:\d*$/u

// The name `Host` gives, its port dropped and in lower case; an IPv6 address keeps its brackets.
function hostname_of(host: string): string {
	return host.replace(PORT_SUFFIX, '').toLowerCase()
}

// An allowed name as `Host` writes it: lower case, an IPv6 address in brackets.
function name_of(allowed: string): string {
	const name = allowed.toLowerCase()
	const is_bare_ipv6 = name.includes(IPV6_SEPARATOR) && !name.startsWith(IPV6_OPEN)

	return is_bare_ipv6 ? `[${name}]` : name
}

// `*.example.com` takes any name under `example.com` at a label boundary, not the bare name; any other
// allowed name takes itself alone, so a bare `*` matches no `Host`.
function is_match(allowed: string, hostname: string): boolean {
	const name = name_of(allowed)

	if (!name.startsWith(WILDCARD_PREFIX)) return name === hostname
	const suffix = name.slice(WILDCARD_PREFIX.length - 1)

	return hostname.length > suffix.length && hostname.endsWith(suffix)
}

// Every name the server answers to: the defaults, the bound address, and those `--allow-host` gives.
function allowed_of(options: ServeOptions): ReadonlyArray<string> {
	return [...DEFAULT_ALLOWED_HOSTS, options.host, ...options.allow_hosts]
}

// The plain-text reply naming the refused `Host` and the flag that serves it; none for a served name.
function refusal_of(host: string | undefined, allowed: ReadonlyArray<string>): string | undefined {
	const hostname = hostname_of(host ?? '')

	if (allowed.some((name) => is_match(name, hostname))) return undefined

	return `josh run:board: Host ${JSON.stringify(host ?? '')} is not served. To serve it, start with --allow-host ${hostname}\n`
}

const run_board_serve_host = { DEFAULT_ALLOWED_HOSTS, allowed_of, refusal_of }

export { run_board_serve_host }
