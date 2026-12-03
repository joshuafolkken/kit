import { readFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it, vi } from 'vitest'
import { notices } from './notices'
import { notices_cli } from './notices-cli'
import { notices_fixture } from './notices-fixture'

const make_directory = temporary_directory()

// A project with one dependency and one peer, its console quiet.
function fixture_project(): string {
	const root = make_directory('notices-cli-')

	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
	notices_fixture.write_root(root, { dependencies: { a: '1' }, peerDependencies: { p: '1' } })
	notices_fixture.write_package(root, 'a', { manifest: { version: '1.0.0', license: 'MIT' } })
	notices_fixture.write_package(root, 'p', { manifest: { version: '2.0.0', license: 'ISC' } })

	return root
}

// A browser bundle that reads the files named, as the fixture has no board to build.
function bundle_of(files: ReadonlyArray<string>): () => Promise<ReadonlyArray<string>> {
	return async function inputs(): Promise<ReadonlyArray<string>> {
		return files
	}
}

describe('notices_cli.main', () => {
	it('writes the file, and --check fails only while it is missing or stale', async () => {
		const root = fixture_project()
		const none = bundle_of([])

		expect(await notices_cli.main([notices_cli.CHECK_FLAG], root, none)).toBe(1)
		expect(await notices_cli.main([], root, none)).toBe(0)
		expect(await notices_cli.main([notices_cli.CHECK_FLAG], root, none)).toBe(0)

		const text = readFileSync(path.join(root, notices.NOTICES_FILE), 'utf8')

		expect(text).toContain(`a@1.0.0\nLicense: MIT\nListed as: ${notices.REASONS.dependency}\n`)
		expect(text).toContain(`p@2.0.0\nLicense: ISC\nListed as: ${notices.REASONS.peer}`)
	})

	it('marks the package of each file the browser bundle reads as sent to the browser', async () => {
		const root = fixture_project()

		expect(await notices_cli.main([], root, bundle_of(['node_modules/a/index.js']))).toBe(0)

		const text = readFileSync(path.join(root, notices.NOTICES_FILE), 'utf8')

		expect(text).toContain(`a@1.0.0\nLicense: MIT\nListed as: ${notices.REASONS.dependency}`)
		expect(text).toContain(notices.REASONS.browser)
	})
})
