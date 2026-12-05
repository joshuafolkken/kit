import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

// A package written into a fixture's `node_modules`, with whatever files it ships beside its manifest.
interface FixturePackage {
	manifest: Record<string, unknown>
	files?: Record<string, string>
}

const MANIFEST = 'package.json'

function write_package(base: string, name: string, fixture: FixturePackage): string {
	const directory = path.join(base, 'node_modules', name)
	const files = Object.entries(fixture.files ?? {})

	mkdirSync(directory, { recursive: true })
	writeFileSync(path.join(directory, MANIFEST), JSON.stringify({ name, ...fixture.manifest }))

	for (const [file, text] of files) writeFileSync(path.join(directory, file), text)

	return directory
}

function write_root(base: string, manifest: Record<string, unknown>): void {
	writeFileSync(path.join(base, MANIFEST), JSON.stringify({ name: 'fixture', ...manifest }))
}

const notices_fixture = { write_package, write_root }

export type { FixturePackage }
export { notices_fixture }
