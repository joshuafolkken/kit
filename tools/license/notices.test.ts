import { readFileSync } from 'node:fs'
import path from 'node:path'
import { board_web_boundary } from '#scripts/build/build-board-web'
import { INLINED_PACKAGES, package_name } from '#scripts/build/build-hooks'
import { build } from 'esbuild'
import { describe, expect, it } from 'vitest'
import { notices } from './notices'

// `THIRD-PARTY-NOTICES` is committed and shipped, so it must be what the installed packages give, and
// every package a shipped bundle carries must be in it under the reason it is shipped.

const REPOSITORY_ROOT = path.join(import.meta.dirname, '..', '..')
const NODE_MODULES_SEGMENT = 'node_modules/'
const { BOARD_DIR, node_boundary } = board_web_boundary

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
