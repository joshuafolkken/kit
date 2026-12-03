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

describe('notices_cli.main', () => {
	it('writes the file, and --check fails only while it is missing or stale', () => {
		const root = fixture_project()

		expect(notices_cli.main([notices_cli.CHECK_FLAG], root)).toBe(1)
		expect(notices_cli.main([], root)).toBe(0)
		expect(notices_cli.main([notices_cli.CHECK_FLAG], root)).toBe(0)

		const text = readFileSync(path.join(root, notices.NOTICES_FILE), 'utf8')

		expect(text).toContain(`a@1.0.0\nLicense: MIT\nListed as: ${notices.REASONS.dependency}`)
		expect(text).toContain(`p@2.0.0\nLicense: ISC\nListed as: ${notices.REASONS.peer}`)
	})
})
