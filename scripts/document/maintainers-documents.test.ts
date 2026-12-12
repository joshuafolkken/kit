import { readdirSync, readFileSync } from 'node:fs'
import { package_file } from '#scripts/claude/skill-fixture'
import { safe_chain_preinstall } from '#scripts/safe-chain/preinstall-command'
import { describe, expect, it } from 'vitest'
import { CONTRIBUTING_DOC, linked_paths, read_document } from './ai-document-fixture'

// Maintainer content sits apart from the user documentation (joshuafolkken/kit#2993): one index
// reaches every maintainer page, and the user lists reach that index instead of the pages.
const MAINTAINERS_DIRECTORY = 'docs/maintainers'
const MAINTAINERS_INDEX = `${MAINTAINERS_DIRECTORY}/README.md`
const RELEASE_PAGE = `${MAINTAINERS_DIRECTORY}/release.md`
const README = 'README.md'
const OVERVIEW = 'docs/overview.md'
const HOW_TO_INDEX = 'docs/how-to.md'
// The README reaches the maintainer index through the contributing guide its "Contributing" link
// opens (joshuafolkken/kit#7241).
const ENTRY_DOCUMENTS: ReadonlyArray<string> = [CONTRIBUTING_DOC, OVERVIEW, HOW_TO_INDEX]
const SECURITY = 'SECURITY.md'
const RELEASES_URL = 'https://github.com/joshuafolkken/kit/releases'
const HEADING_LINE = /^#{2,} (.+)$/gmu

// GitHub's anchor for a plain-text heading: lower case, spaces as hyphens.
function heading_anchors(text: string): Array<string> {
	return [...text.matchAll(HEADING_LINE)].map((match) =>
		(match[1] ?? '').toLowerCase().replaceAll(' ', '-'),
	)
}

interface Manifest {
	files: Array<string>
}

function markdown_in(directory: string): Array<string> {
	return readdirSync(package_file(directory), { encoding: 'utf8' })
		.filter((entry) => entry.endsWith('.md'))
		.map((entry) => `${directory}/${entry}`)
}

function published_entries(): Array<string> {
	const manifest = JSON.parse(readFileSync(package_file('package.json'), 'utf8')) as Manifest

	return manifest.files.filter((entry) => !entry.startsWith('!'))
}

describe('the maintainer documentation', () => {
	it('indexes every maintainer page', () => {
		const linked = new Set(linked_paths(MAINTAINERS_INDEX))
		const pages = markdown_in(MAINTAINERS_DIRECTORY)

		expect(pages.filter((path) => path !== MAINTAINERS_INDEX && !linked.has(path))).toStrictEqual(
			[],
		)
	})

	it.each(ENTRY_DOCUMENTS)('%s links to the maintainer index', (path) => {
		expect(linked_paths(path)).toContain(MAINTAINERS_INDEX)
	})

	it('keeps the release procedure out of the how-to index', () => {
		expect(linked_paths(HOW_TO_INDEX)).not.toContain(RELEASE_PAGE)
	})
})

describe('the security policy', () => {
	// The closing backtick or slash keeps `lefthook` from being satisfied by `lefthook install`.
	it.each(published_entries())('names the published entry %s', (entry) => {
		const text = read_document(SECURITY)

		expect([`\`${entry}\``, `\`${entry}/\``].some((form) => text.includes(form))).toBe(true)
	})

	// joshuafolkken/kit#3269: the preinstall warning links here instead of installing safe-chain.
	it('holds the install section the preinstall warning links to', () => {
		expect(heading_anchors(read_document(SECURITY))).toContain(
			safe_chain_preinstall.INSTALL_GUIDE_ANCHOR,
		)
	})
})

describe('the release notes', () => {
	it('are linked from the README', () => {
		expect(read_document(README)).toContain(RELEASES_URL)
	})
})
