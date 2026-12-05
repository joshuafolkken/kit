import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { notices_browser } from './notices-browser'
import { notices_fixture } from './notices-fixture'

const make_directory = temporary_directory()

describe('notices_browser.bundled_keys', () => {
	it('names each package a bundled file belongs to once, scoped and nested ones included', () => {
		const root = make_directory('notices-browser-')
		const nested = path.join(root, 'node_modules', '.store', 'b@2.0.0')

		notices_fixture.write_package(root, 'a', { manifest: { version: '1.0.0' } })
		notices_fixture.write_package(nested, '@s/b', { manifest: { version: '2.0.0' } })

		const keys = notices_browser.bundled_keys(root, [
			'node_modules/a/index.js',
			'node_modules/a/lib/inner.js',
			'node_modules/.store/b@2.0.0/node_modules/@s/b/dist/index.js',
		])

		expect([...keys]).toStrictEqual(['a@1.0.0', '@s/b@2.0.0'])
	})
})
