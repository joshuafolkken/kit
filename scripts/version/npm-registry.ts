import { json_value } from '#scripts/lib/json-value'
import { package_manifest } from '#scripts/lib/package-manifest'
import { safe_chain_proxy } from '#scripts/lib/safe-chain-proxy'
import { COMMAND_TIMEOUT_MS, FETCH_TIMEOUT_MS } from '#scripts/lib/timeouts'
import { execaSync } from 'execa'
import semver from 'semver'
import { z } from 'zod'
import { KIT_PACKAGE_NAME } from './kit-descriptor'
import { release_age } from './release-age'

// The public npm registry, read without credentials so a consumer who installed from public npm
// can see the latest release without a `read:packages` GitHub token. The
// GitHub Packages versions API stays the source for other packages whose scope is routed there.
// Kit always checks npm; version-remote retains GitHub as a diagnostic/legacy lookup fallback,
// while kit upgrades still require npm publication and never switch acquisition back to GitHub.
const PUBLIC_REGISTRY = 'https://registry.npmjs.org'
// The abbreviated packument carries `dist-tags` without every version's full manifest.
const ABBREVIATED_ACCEPT = 'application/vnd.npm.install-v1+json'
const FULL_ACCEPT = 'application/json'
const SCOPE_SEPARATOR = '/'
const ENCODED_SCOPE_SEPARATOR = '%2f'
const SCOPE_PATTERN = /^@[^/]+(?=\/)/u
const SCOPE_REGISTRY_SUFFIX = ':registry'
const GITHUB_REGISTRY_HOST = 'npm.pkg.github.com'
const PNPM = 'pnpm'
const JSON_FLAG = '--json'
const FAILURE_EXIT_CODE = 1
const github_scopes = new Map<string, boolean>()

type ViewFormat = 'json' | 'text'

interface ViewAnswer {
	exit_code: number
	stdout: string
}

// The version commands are synchronous end to end and exported that way to consumers, so the
// request runs in a child Node process rather than turning the whole chain async. Node's own
// `fetch` needs no external binary. A 404 exits `NOT_FOUND_EXIT_CODE`, the registry's "not
// published"; any other failure (another status, a network error, the timeout) exits otherwise, so a
// caller that must not read a failure as "not published" can tell the two apart. The child leaves
// safe-chain's proxy, whose minimum-age filter would hide a version published minutes ago
// (`safe-chain-proxy.ts`): this reader answers what public npm carries.
const NOT_FOUND_EXIT_CODE = 2
const FETCH_SCRIPT = [
	'const [url, accept] = process.argv.slice(1)',
	'const response = await fetch(url, { headers: { accept } }).catch((error) => { console.error(String(error.cause ?? error)); process.exit(1) })',
	`if (!response.ok) { console.error(\`HTTP \${response.status}\`); process.exit(response.status === 404 ? ${String(NOT_FOUND_EXIT_CODE)} : 1) }`,
	'process.stdout.write(await response.text())',
].join('\n')

// How a failed request reads: as no answer (`tolerate`, the version checks that fall back or go on
// offline), as an error (`throw`), or as an error unless the registry answered 404
// (`throw_unless_absent`, a launch that must not take a failure for "not published").
type FailureMode = 'tolerate' | 'throw' | 'throw_unless_absent'

// Public npm's answer for one version: listed, absent (a 404 or no matching document), or a read that
// failed — another status, a network error or the timeout — with its cause.
type PublicListing =
	{ kind: 'listed' } | { kind: 'absent' } | { kind: 'unreadable'; reason: string }

const LISTED: PublicListing = { kind: 'listed' }
const ABSENT: PublicListing = { kind: 'absent' }

// A registry-supplied version is used only when it is exactly a semver version — it ends up inside an
// install command, so `1.0.0;curl…|sh` or any other text is refused at the source, not downstream.
const version_schema = z.string().refine((value) => semver.valid(value) === value)
const latest_schema = z.looseObject({ 'dist-tags': z.looseObject({ latest: version_schema }) })
const public_version_schema = z.looseObject({
	name: z.string(),
	version: version_schema,
	dist: z.looseObject({ tarball: z.url(), integrity: z.string() }),
})
const times_schema = z.looseObject({ time: release_age.release_times_schema })
const name_schema = z.looseObject({ name: z.string().optional() })
const PUBLISHING_SCOPE = '@joshuafolkken/'

// The packument URL for a package name; a scoped name keeps its `@` and encodes the separator, the
// form the registry documents for scoped packages.
function packument_url(package_name: string): string {
	return `${PUBLIC_REGISTRY}/${package_name.replace(SCOPE_SEPARATOR, () => ENCODED_SCOPE_SEPARATOR)}`
}

// Throws for a failed request the caller's `failure` mode does not read as "no answer".
function assert_tolerated(
	package_name: string,
	result: { exitCode?: number | undefined; stderr: string; timedOut?: boolean },
	failure: FailureMode,
): void {
	const is_absent = result.exitCode === NOT_FOUND_EXIT_CODE

	if (failure === 'tolerate' || (failure === 'throw_unless_absent' && is_absent)) return
	const cause = result.timedOut === true ? 'timed out' : `exit ${String(result.exitCode)}`

	throw new Error(`Public npm request failed: ${package_name}: ${cause}: ${result.stderr}`)
}

function read_packument(
	package_name: string,
	accept: string,
	failure: FailureMode = 'tolerate',
	version?: string,
): unknown {
	const base = packument_url(package_name)
	const url = version === undefined ? base : `${base}/${version}`
	const result = execaSync(
		process.execPath,
		['--input-type=module', '-e', FETCH_SCRIPT, url, accept],
		{ reject: false, timeout: FETCH_TIMEOUT_MS, ...safe_chain_proxy.direct_environment() },
	)

	const is_success = result.exitCode === 0

	if (!is_success) assert_tolerated(package_name, result, failure)

	return is_success ? json_value.parse_or_undefined(result.stdout) : undefined
}

// The host is compared, not searched for, so a registry carrying it only in its path is not GitHub.
function is_github_registry(value: string): boolean {
	try {
		const url = new URL(value)

		return url.protocol === 'https:' && url.hostname === GITHUB_REGISTRY_HOST
	} catch {
		return false
	}
}

// Whether this checkout installs the package's scope from GitHub Packages, read with
// `pnpm config get` (project `.npmrc` over user `~/.npmrc`). The two
// registries are published by parallel jobs and can drift, so a consumer routed to GitHub Packages
// keeps reading it: public npm could otherwise offer a release its registry does not carry yet.
// Memoized per scope for the generic consumers; kit bypasses this legacy registry routing.
function is_github_scope(scope: string): boolean {
	const is_cached_github = github_scopes.get(scope)
	if (is_cached_github !== undefined) return is_cached_github
	const result = execaSync(PNPM, ['config', 'get', `${scope}${SCOPE_REGISTRY_SUFFIX}`], {
		reject: false,
		timeout: FETCH_TIMEOUT_MS,
	})
	const is_github = result.exitCode === 0 && is_github_registry(result.stdout.trim())

	github_scopes.set(scope, is_github)

	return is_github
}

function is_public_source(package_name: string): boolean {
	if (package_name === KIT_PACKAGE_NAME) return true
	const scope = SCOPE_PATTERN.exec(package_name)?.[0]

	return scope === undefined || !is_github_scope(scope)
}

// The `latest` dist-tag on public npm, or nothing when the package is not installed from there or
// the registry cannot answer for it (offline, timed out, or not published there); `failure` makes a
// failed request other than a 404 an error instead.
function read_latest(package_name: string, failure: FailureMode = 'tolerate'): string | undefined {
	if (!is_public_source(package_name)) return undefined
	const parsed = latest_schema.safeParse(read_packument(package_name, ABBREVIATED_ACCEPT, failure))

	return parsed.success ? parsed.data['dist-tags'].latest : undefined
}

// The version → publish-date map from public npm, under the same source rule as `read_latest`. It
// also carries `created` / `modified` keys, which the release-age selector skips as non-semver.
function read_release_times(
	package_name: string,
	failure: FailureMode = 'tolerate',
): Record<string, string> | undefined {
	if (!is_public_source(package_name)) return undefined
	const parsed = times_schema.safeParse(read_packument(package_name, FULL_ACCEPT, failure))

	return parsed.success ? parsed.data.time : undefined
}

// The version's own document on public npm, when it is exactly `<name>@<version>`.
function read_version_document(
	package_name: string,
	version: string,
	failure: FailureMode,
): z.infer<typeof public_version_schema> | undefined {
	if (!version_schema.safeParse(version).success) return undefined
	const selected = public_version_schema.safeParse(
		read_packument(package_name, FULL_ACCEPT, failure, version),
	)
	if (!selected.success) return undefined
	const entry = selected.data

	return entry.name === package_name && entry.version === version ? entry : undefined
}

// The destination artifact, regardless of the checkout's old scope registry mapping.
function read_public_version(
	package_name: string,
	version: string,
): z.infer<typeof public_version_schema> | undefined {
	return read_version_document(package_name, version, 'throw')
}

// Whether public npm already carries `<name>@<version>`, a failed read kept apart from "not there".
// **Asked of public npm regardless of how this checkout routes the scope**, unlike `read_latest`:
// `josh release` waits for `publish.yml`'s `publish-npm` job and links the npmjs.com page. It reads the
// version's own document, not the full packument — that one runs to megabytes past a thousand versions
// and can outlast the request timeout on every read (v1.4143.0, 2026-12-18).
function read_public_listing(package_name: string, version: string): PublicListing {
	try {
		return read_version_document(package_name, version, 'throw_unless_absent') === undefined
			? ABSENT
			: LISTED
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error)

		return { kind: 'unreadable', reason: message.trim() }
	}
}

// **The one answer to "does this repository publish to npm"**: its package name when public npm
// already carries it under kit's scope, otherwise nothing. Neither GitHub visibility nor `private`
// decides it — a forgotten `private: true` must not turn publishing on — and the scope keeps a
// consumer whose name collides with someone else's package from reading as published. No name,
// another scope, and a registry that cannot answer all read as "does not publish". A new kit's first
// version is published by hand: npm trusted publishing needs the package to exist.
function published_package_name(cwd: string): string | undefined {
	const name = package_manifest.read_manifest_if_valid(cwd, name_schema)?.name
	if (name?.startsWith(PUBLISHING_SCOPE) !== true) return undefined

	return latest_schema.safeParse(read_packument(name, ABBREVIATED_ACCEPT)).success
		? name
		: undefined
}

// A `pnpm view` answer, for a question that has to see what the package manager sees: the
// checkout's own registry routing, and safe-chain's minimum-age filter when it is shimmed on PATH.
// `pnpm` rather than `npm`, because npm refuses to run at all inside a project whose
// `devEngines.packageManager` names pnpm with an `onFail` other than `"warn"` / `"ignore"` (kit
// ships `"download"`), failing with EBADDEVENGINES instead of answering.
function view(spec: string, field: string, format: ViewFormat = 'text'): ViewAnswer {
	const format_arguments = format === 'json' ? [JSON_FLAG] : []
	const result = execaSync(PNPM, ['view', spec, field, ...format_arguments], {
		reject: false,
		timeout: COMMAND_TIMEOUT_MS,
	})

	return { exit_code: result.exitCode ?? FAILURE_EXIT_CODE, stdout: result.stdout }
}

// The version itself, or nothing when it is not exactly a semver version.
function valid_version(value: string): string | undefined {
	return version_schema.safeParse(value).success ? value : undefined
}

const npm_registry = {
	packument_url,
	published_package_name,
	read_latest,
	read_public_listing,
	read_public_version,
	read_release_times,
	valid_version,
	view,
}

export { npm_registry }
export type { PublicListing, ViewAnswer }
