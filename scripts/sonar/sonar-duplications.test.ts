import { afterEach, describe, expect, it, vi } from 'vitest'
import { sonar_duplications } from './sonar-duplications'

// `sonar:new-code` names the files and line ranges of a pull request's new duplicated blocks.
// SonarCloud is replaced by a `fetch` stand-in, so no request leaves the machine; a failed read must
// turn into a note line rather than throw.

const PROJECT_KEY = 'demo_key'
const PULL_REQUEST = '42'
const TREE_PATH = '/api/measures/component_tree'
const SHOW_PATH = '/api/duplications/show'
const OK_STATUS = 200
const NOT_FOUND_STATUS = 404
const FILE_A = `${PROJECT_KEY}:src/a.ts`
const FILE_B = `${PROJECT_KEY}:src/b.ts`

function tree_component(key: string, path: string, blocks: string): object {
	const measure = { metric: 'new_duplicated_blocks', periods: [{ index: 1, value: blocks }] }

	return { key, path, measures: [measure] }
}

const TREE_BODY = {
	components: [tree_component(FILE_A, 'src/a.ts', '1'), tree_component(FILE_B, 'src/b.ts', '0')],
}

const SHOW_BODY = {
	duplications: [
		{
			blocks: [
				{ from: 10, size: 15, _ref: '1' },
				{ from: 30, size: 15, _ref: '2' },
			],
		},
	],
	files: {
		'1': { key: FILE_A, name: 'src/a.ts' },
		'2': { key: FILE_B, name: 'src/b.ts' },
	},
}

interface StubBodies {
	tree: object | undefined
	show: object | undefined
}

function stub_response(body: object | undefined): Response {
	return body === undefined
		? new Response('', { status: NOT_FOUND_STATUS })
		: Response.json(body, { status: OK_STATUS })
}

function sonar_stub(bodies: StubBodies): (input: unknown) => Promise<Response> {
	return async (input) => {
		const url = String(input)
		if (url.includes(TREE_PATH)) return stub_response(bodies.tree)

		return stub_response(url.includes(SHOW_PATH) ? bodies.show : undefined)
	}
}

async function locate_with(bodies: StubBodies): Promise<ReadonlyArray<string>> {
	vi.stubGlobal('fetch', sonar_stub(bodies))

	return await sonar_duplications.locate(PROJECT_KEY, PULL_REQUEST)
}

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('sonar_duplications urls', () => {
	it('asks for the files carrying new duplicated blocks on the pull request', () => {
		const url = new URL(sonar_duplications.tree_url(PROJECT_KEY, PULL_REQUEST))

		expect(url.pathname).toBe(TREE_PATH)
		expect(url.searchParams.get('component')).toBe(PROJECT_KEY)
		expect(url.searchParams.get('metricKeys')).toBe('new_duplicated_blocks')
		expect(url.searchParams.get('qualifiers')).toBe('FIL')
		expect(url.searchParams.get('pullRequest')).toBe(PULL_REQUEST)
	})

	it('asks for one file’s duplications on the pull request', () => {
		const url = new URL(sonar_duplications.show_url(FILE_A, PULL_REQUEST))

		expect(url.pathname).toBe(SHOW_PATH)
		expect(url.searchParams.get('key')).toBe(FILE_A)
		expect(url.searchParams.get('pullRequest')).toBe(PULL_REQUEST)
	})
})

describe('sonar_duplications.locate', () => {
	it('names each file with new duplicated blocks and the line ranges of each group', async () => {
		const lines = await locate_with({ tree: TREE_BODY, show: SHOW_BODY })

		expect(lines).toStrictEqual([
			'duplicated\tsrc/a.ts\t1 new block(s)',
			'  src/a.ts:10-24 = src/b.ts:30-44',
		])
	})

	it('keeps the file line with a note when its ranges cannot be read', async () => {
		const lines = await locate_with({ tree: TREE_BODY, show: undefined })

		expect(lines).toHaveLength(1)
		expect(lines[0]).toMatch(
			/^duplicated\tsrc\/a\.ts\t1 new block\(s\)\t\(ranges unreadable: HTTP 404\)$/u,
		)
	})

	it('prints one note line when the file list cannot be read', async () => {
		const lines = await locate_with({ tree: undefined, show: SHOW_BODY })

		expect(lines).toStrictEqual(['duplicated: files unreadable (HTTP 404)'])
	})
})
