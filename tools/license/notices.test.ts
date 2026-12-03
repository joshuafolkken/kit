import { readFileSync } from 'node:fs'
import path from 'node:path'
import { board_web_boundary } from '#scripts/build/build-board-web'
import { INLINED_PACKAGES, package_name, SHIPPED_LICENSES } from '#scripts/build/build-hooks'
import { build } from 'esbuild'
import { describe, expect, it } from 'vitest'
import { notices, type Entry } from './notices'
import { notices_entry } from './notices-entry'
import { notices_graph } from './notices-graph'

// `THIRD-PARTY-NOTICES` is committed and shipped, so it must be what the installed packages give, and
// every package a shipped bundle carries must be in it under the reason it is shipped.

const REPOSITORY_ROOT = path.join(import.meta.dirname, '..', '..')
const NODE_MODULES_SEGMENT = 'node_modules/'
const { BOARD_DIR, node_boundary } = board_web_boundary
const { license_of } = notices_entry

// The package a bundled file belongs to: the name after its last `node_modules/`.
function installed_package(file: string): string {
	return package_name(file.split(NODE_MODULES_SEGMENT).at(-1) ?? '')
}

// The npm packages esbuild bundles into the served board's browser bundle.
async function browser_bundle_packages(): Promise<Array<string>> {
	const { metafile } = await build({
		absWorkingDir: REPOSITORY_ROOT,
		entryPoints: [path.join(BOARD_DIR, 'run-board-web-main.ts')],
		bundle: true,
		platform: 'browser',
		format: 'iife',
		write: false,
		metafile: true,
		logLevel: 'silent',
		inject: [path.join(BOARD_DIR, 'run-board-web-process.ts')],
		plugins: [node_boundary()],
	})
	const inputs = Object.keys(metafile.inputs).filter((file) => file.includes(NODE_MODULES_SEGMENT))

	return [...new Set(inputs.map((file) => installed_package(file)))]
}

function names_with(reason: string): Set<string> {
	const { entries } = notices.gather(REPOSITORY_ROOT)

	return new Set(
		entries
			.filter((entry) => entry.reasons.includes(reason))
			.map((entry) => entry.found.manifest.name),
	)
}

describe('THIRD-PARTY-NOTICES', () => {
	it('is what `pnpm josh notices` writes for the installed packages', () => {
		const committed = readFileSync(path.join(REPOSITORY_ROOT, notices.NOTICES_FILE), 'utf8')

		expect(notices.render(notices.gather(REPOSITORY_ROOT))).toBe(committed)
	})

	it('lists every package the served board bundle carries as sent to the browser', async () => {
		const browser = names_with(notices.REASONS.browser)
		const bundled = await browser_bundle_packages()

		expect(bundled.filter((name) => !browser.has(name))).toStrictEqual([])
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
	return notices
		.gather(REPOSITORY_ROOT)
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
