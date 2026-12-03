import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { notices_fixture } from './notices-fixture'
import { notices_graph } from './notices-graph'

const make_directory = temporary_directory()
const { write_package } = notices_fixture
const VERSION = '1.0.0'
const TOOL = `tool@${VERSION}`

function keys(root: string, roots: Record<string, string>): Array<string> {
	return [...notices_graph.walk(root, roots).installed.keys()]
}

describe('notices_graph.walk', () => {
	it('follows each dependency where Node resolves it, nested before hoisted', () => {
		const root = make_directory('notices-graph-')
		const parent = write_package(root, 'a', {
			manifest: { version: '1.0.0', dependencies: { b: '^2.0.0', c: '^1.0.0' } },
		})

		write_package(parent, 'b', { manifest: { version: '2.0.0' } })
		write_package(root, 'b', { manifest: { version: '1.0.0' } })
		write_package(root, 'c', { manifest: { version: '1.0.0', dependencies: { b: '^1.0.0' } } })

		expect(keys(root, { a: '^1.0.0' })).toStrictEqual(['a@1.0.0', 'b@2.0.0', 'c@1.0.0', 'b@1.0.0'])
	})

	it('names an optional dependency kept to a platform by its range, installed here or not', () => {
		const root = make_directory('notices-graph-platform-')

		write_package(root, 'tool', {
			manifest: { version: VERSION, optionalDependencies: { 'tool-here': '1', 'tool-away': '1' } },
		})
		write_package(root, 'tool-here', { manifest: { version: VERSION, os: ['darwin', 'linux'] } })

		const closure = notices_graph.walk(root, { tool: '^1.0.0' })

		expect([...closure.installed.keys()]).toStrictEqual([TOOL])
		expect([...closure.platform.values()]).toStrictEqual([
			{ name: 'tool-away', range: '1', parent: TOOL },
			{ name: 'tool-here', range: '1', parent: TOOL },
		])
	})
})

describe('notices_graph.walk — optional and missing packages', () => {
	it('reads an optional dependency bound to no platform like any other', () => {
		const root = make_directory('notices-graph-optional-')

		write_package(root, 'a', { manifest: { version: '1.0.0', optionalDependencies: { b: '1' } } })
		write_package(root, 'b', { manifest: { version: '1.0.0' } })

		expect(keys(root, { a: '1' })).toStrictEqual(['a@1.0.0', 'b@1.0.0'])
	})

	it('fails on a required dependency that is not installed, naming who requires it', () => {
		const root = make_directory('notices-graph-missing-')

		write_package(root, 'a', { manifest: { version: '1.0.0', dependencies: { gone: '1' } } })

		expect(() => notices_graph.walk(root, { a: '1' })).toThrow(
			'gone is not installed (required by a@1.0.0)',
		)
	})
})
