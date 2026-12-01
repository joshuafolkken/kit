import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const CONFIG_PATH = path.resolve(import.meta.dirname, '../../osv-scanner.toml')
const CONFIG = readFileSync(CONFIG_PATH, 'utf8')
const ENTRY_HEADER = '[[IgnoredVulns]]'
const EXPECTED_ENTRIES = [
	{ id: 'GHSA-fc5q-39xc-vjpf', expiry: '2026-12-02' },
	{ id: 'GHSA-ghv9-86vm-4v8m', expiry: '2026-12-02T18:50:00Z' },
]

function read_entries(): Array<string> {
	return CONFIG.split(ENTRY_HEADER).slice(1)
}

function read_value(entry: string, key: string): string | undefined {
	const match = new RegExp(String.raw`^${key}\s*=\s*(.+)$`, 'mu').exec(entry)

	return match?.[1]?.trim()
}

describe('osv-scanner.toml', () => {
	it('ignores exactly two advisories', () => {
		expect(read_entries()).toHaveLength(EXPECTED_ENTRIES.length)
	})

	it('ignores only the picomatch and cross-spawn advisories, in order', () => {
		const ids = read_entries().map((entry) => read_value(entry, 'id'))

		expect(ids).toStrictEqual(EXPECTED_ENTRIES.map((expected) => `"${expected.id}"`))
	})

	it('expires each ignore on the decided TOML date or datetime', () => {
		const expiries = read_entries().map((entry) => read_value(entry, 'ignoreUntil'))

		expect(expiries).toStrictEqual(EXPECTED_ENTRIES.map((expected) => expected.expiry))
	})

	it('states a non-empty reason for each ignore', () => {
		for (const entry of read_entries()) {
			expect(read_value(entry, 'reason')).toMatch(/^".+"$/u)
		}
	})
})
