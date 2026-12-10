import {
	registerHooks,
	type LoadFnOutput,
	type LoadHookContext,
	type ResolveFnOutput,
	type ResolveHookContext,
} from 'node:module'
import { library_paths } from '#scripts/build/library-entries'
import { run_board_theme_addon_api } from './addon/run-board-theme-addon-api'

// The kit entries a theme add-on imports are the running kit's, not the copy in the add-on's own
// `node_modules`: one kit, so a kit change shows in a theme repository beside it at once. The terminal's
// host hands each one the very module it runs itself — through a module made at load that reads it from
// `globalThis`, as a host bundled into `dist/josh.js` has no file of it to point at
// (`register`). The browser's bundle builds the same entry's source in once (`files`,
// `build-board-web.ts`). An entry not listed here, `theme/testing` among them, resolves as it would.

// The next hooks in the chain, as `registerHooks` hands them.
type NextResolve = (specifier: string, context?: Partial<ResolveHookContext>) => ResolveFnOutput
type NextLoad = (url: string, context?: Partial<LoadHookContext>) => LoadFnOutput

const PACKAGE = '@joshuafolkken/kit'
const SCHEME = 'josh-kit-host:'
const MODULES_KEY = Symbol.for('josh.kit.host-modules')
// The runtime exports of the module the host runs for each library an add-on imports at run time, by
// subpath; the entry's type exports have none.
const HOST_MODULES: ReadonlyMap<string, Readonly<Record<string, unknown>>> = new Map([
	['theme', { run_board_theme_addon_api }],
])

// The subpath `specifier` names in kit, where the host hands it; none otherwise.
function subpath_of(specifier: string): string | undefined {
	const subpath = specifier.slice(PACKAGE.length + 1)

	return specifier === `${PACKAGE}/${subpath}` && HOST_MODULES.has(subpath) ? subpath : undefined
}

// The source of the module that hands an add-on the host's `subpath`, export by export.
function module_source(subpath: string): string {
	const names = Object.keys(HOST_MODULES.get(subpath) ?? {})
	const host = `globalThis[Symbol.for(${JSON.stringify(MODULES_KEY.description)})].get(${JSON.stringify(subpath)})`
	const exports = names.map((name) => `export const ${name} = host[${JSON.stringify(name)}]`)

	return [`const host = ${host}`, ...exports].join('\n')
}

// A listed kit entry resolved to the module made for it; anything else as it would.
function resolve(
	specifier: string,
	context: ResolveHookContext,
	next_resolve: NextResolve,
): ResolveFnOutput {
	const subpath = subpath_of(specifier)

	if (subpath === undefined) return next_resolve(specifier, context)

	return { url: `${SCHEME}${subpath}`, shortCircuit: true }
}

// The module made for a listed kit entry; any other URL loaded as it would.
function load(url: string, context: LoadHookContext, next_load: NextLoad): LoadFnOutput {
	if (!url.startsWith(SCHEME)) return next_load(url, context)

	return { format: 'module', source: module_source(url.slice(SCHEME.length)), shortCircuit: true }
}

// Hands every later import of a listed kit entry the host's module; called once, before the add-ons load.
function register(): void {
	Reflect.set(globalThis, MODULES_KEY, HOST_MODULES)
	registerHooks({ resolve, load })
}

// Each listed entry's specifier and the source file the browser's bundle builds in for it.
function files(): ReadonlyMap<string, string> {
	return new Map(
		[...HOST_MODULES.keys()].map((subpath) => [
			`${PACKAGE}/${subpath}`,
			library_paths(subpath).entry_point,
		]),
	)
}

const run_board_theme_addon_host = { files, load, module_source, register, resolve, subpath_of }

export { run_board_theme_addon_host }
