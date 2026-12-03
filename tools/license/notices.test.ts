import { readFileSync } from 'node:fs'
import path from 'node:path'
import { INLINED_PACKAGES, SHIPPED_LICENSES } from '#scripts/build/build-hooks'
import { describe, expect, it } from 'vitest'
import { notices, type Entry, type Listing } from './notices'
import { notices_browser } from './notices-browser'
import { notices_entry } from './notices-entry'
import { notices_graph } from './notices-graph'

// `THIRD-PARTY-NOTICES` is committed and shipped, so it must be what the installed packages give, and
// every package a shipped bundle carries must be in it under the reason it is shipped.

const REPOSITORY_ROOT = path.join(import.meta.dirname, '..', '..')
const { license_of } = notices_entry
// The npm packages the served board's browser bundle may carry: the text measuring the view draws with.
const BROWSER_BUNDLE_ALLOWED: ReadonlySet<string> = new Set([
	'ansi-regex',
	'get-east-asian-width',
	'string-width',
	'strip-ansi',
])
// The browser bundle's packages, built once for the suite (`notices-browser.ts`).
const BUNDLED = notices_browser.bundled_keys(
	REPOSITORY_ROOT,
	await notices_browser.bundle_inputs(REPOSITORY_ROOT),
)

function listing(): Listing {
	return notices.gather(REPOSITORY_ROOT, BUNDLED)
}

function keys_with(reason: string): Set<string> {
	return new Set(
		listing()
			.entries.filter((entry) => entry.reasons.includes(reason))
			.map((entry) => notices_graph.key_of(entry.found.manifest)),
	)
}

function names_with(reason: string): Set<string> {
	return new Set([...keys_with(reason)].map((key) => key.slice(0, key.lastIndexOf('@'))))
}

describe('THIRD-PARTY-NOTICES', () => {
	it('is what `pnpm josh notices` writes for the installed packages', () => {
		const committed = readFileSync(path.join(REPOSITORY_ROOT, notices.NOTICES_FILE), 'utf8')

		expect(notices.render(listing())).toBe(committed)
	})

	it('lists every package the served board bundle carries as sent to the browser', () => {
		const browser = keys_with(notices.REASONS.browser)

		expect([...BUNDLED].filter((key) => !browser.has(key))).toStrictEqual([])
	})

	// joshuafolkken/kit#9377: a terminal package once reached the browser through a board module that
	// borrowed one value of it; the bundle carries only the packages the view draws with.
	it('bundles for the browser only the packages BROWSER_BUNDLE_ALLOWED names', () => {
		const names = [...BUNDLED].map((key) => key.slice(0, key.lastIndexOf('@')))

		expect(
			names.filter((name) => !BROWSER_BUNDLE_ALLOWED.has(name)),
			'The served board’s browser bundle carries a package not declared for it. Keep it out — move ' +
				'what the view needs into a light board module — or declare it here.',
		).toStrictEqual([])
	})

	it('lists every package inlined into the commands and hooks as an inlined dependency', () => {
		const dependencies = names_with(notices.REASONS.dependency)
		const inlined = names_with(notices.REASONS.inlined)
		const unlisted = [...INLINED_PACKAGES].filter(
			(name) => !dependencies.has(name) || !inlined.has(name),
		)

		expect(unlisted).toStrictEqual([])
	})
})

// `name@version (license)` of each listed package `is_held` picks whose license `allowed` lacks.
function outside(
	allowed: ReadonlySet<string>,
	is_held: (entry: Entry) => boolean = () => true,
): Array<string> {
	return listing()
		.entries.filter((entry) => is_held(entry))
		.map((entry) => [notices_graph.key_of(entry.found.manifest), license_of(entry.found.manifest)])
		.filter(([, license = '']) => !allowed.has(license))
		.map(([key = '', license = '']) => `${key} (${license})`)
}

function is_shipped(entry: Entry): boolean {
	return (
		entry.reasons.includes(notices.REASONS.inlined) ||
		entry.reasons.includes(notices.REASONS.browser)
	)
}

describe('the licenses in THIRD-PARTY-NOTICES', () => {
	it('ships inlined or browser code only under a license in SHIPPED_LICENSES', () => {
		expect(
			outside(SHIPPED_LICENSES, is_shipped),
			'This package would be distributed inside kit’s bundle or sent to the browser under a license ' +
				'outside SHIPPED_LICENSES (scripts/build/build-hooks.ts). Keep it external — out of ' +
				'INLINED_PACKAGES and the served board — or get the owner’s decision ' +
				'(docs/maintainers/publishing.md → "License decisions").',
		).toStrictEqual([])
	})

	it('lists no license the owner has not accepted', () => {
		const accepted = new Set([...SHIPPED_LICENSES, ...notices.INSTALLED_LICENSES])

		expect(
			outside(accepted),
			'A dependency brought a license no decision covers. It is the owner’s decision: record it in ' +
				'docs/maintainers/publishing.md → "License decisions", then add it to INSTALLED_LICENSES ' +
				'(tools/license/notices.ts).',
		).toStrictEqual([])
	})
})
