import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { notices_entry } from './notices-entry'
import { notices_fixture } from './notices-fixture'
import { notices_graph, type Installed, type Manifest } from './notices-graph'

const make_directory = temporary_directory()

function installed(
	files: Record<string, string>,
	manifest: Record<string, unknown> = {},
): Installed {
	const root = make_directory('notices-entry-')
	const directory = notices_fixture.write_package(root, 'pkg', {
		manifest: { version: '1.2.3', license: 'MIT', ...manifest },
		files,
	})

	return { directory, manifest: notices_graph.read_manifest(directory) }
}

function manifest_of(fields: Partial<Manifest>): Manifest {
	return { name: 'pkg', version: '1.0.0', ...fields }
}

describe('notices_entry.notice_files', () => {
	it('takes every license, licence, copying and notice file, and no module of that name', () => {
		const { directory } = installed({
			'LICENSE-MIT': 'a',
			'licence.md': 'b',
			COPYING: 'c',
			NOTICE: 'd',
			'ThirdPartyNoticeText.txt': 'e',
			'license.js': 'f',
			'README.md': 'g',
		})

		expect(notices_entry.notice_files(directory)).toStrictEqual([
			'COPYING',
			'licence.md',
			'LICENSE-MIT',
			'NOTICE',
			'ThirdPartyNoticeText.txt',
		])
	})
})

describe('notices_entry.license_of', () => {
	it('reads the license field, its object form and the retired licenses array', () => {
		expect(notices_entry.license_of(manifest_of({ license: 'ISC' }))).toBe('ISC')
		expect(notices_entry.license_of(manifest_of({ license: { type: 'MIT' } }))).toBe('MIT')
		expect(
			notices_entry.license_of(
				manifest_of({ licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] }),
			),
		).toBe('MIT, Apache-2.0')
	})

	it('says so when the manifest declares no license', () => {
		expect(notices_entry.license_of(manifest_of({}))).toBe(
			'UNKNOWN (the package.json declares no license)',
		)
	})
})

describe('notices_entry.render', () => {
	it('heads the text with the package, its license, repository and why it is listed', () => {
		const found = installed(
			{ LICENSE: 'Copyright (c) Someone\r\n\r\nPermission is granted.\r\n\r\n' },
			{ repository: { url: 'git+https://example.com/pkg.git' }, homepage: 'https://example.com' },
		)

		expect(notices_entry.render(found, ['dependency', 'inlined'])).toBe(
			[
				'pkg@1.2.3',
				'License: MIT',
				'Repository: git+https://example.com/pkg.git',
				'Homepage: https://example.com',
				'Listed as: dependency; inlined',
				'-'.repeat(80),
				'[LICENSE]',
				'',
				'Copyright (c) Someone\n\nPermission is granted.',
			].join('\n'),
		)
	})

	it('says no license text was found when the package ships none', () => {
		const found = installed({})

		expect(notices_entry.has_text(found)).toBe(false)
		expect(notices_entry.render(found, ['dependency'])).toContain(
			'No license text was found in the package; its package.json declares the license above.',
		)
	})
})
