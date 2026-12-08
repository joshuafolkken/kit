import { describe, expect, it } from 'vitest'
import { strip_guards } from './build-hooks'

const ENTRY = '/repo/scripts/hooks/stop-guard.ts'
const INLINED = '/repo/scripts/run/hold/run-hold-main.ts'
const CLI_ENTRY_GUARD = 'if (cli_entry.is_main(import.meta.url)) await main()'

describe('strip_guards', () => {
	const strip = strip_guards(new Set([ENTRY]))

	it.each([
		'if (process.argv[1] === fileURLToPath(import.meta.url)) await main()',
		CLI_ENTRY_GUARD,
	])('builds an inlined module guard `%s` as false', (source) => {
		expect(strip(source, INLINED)).toBe('if (false) await main()')
	})

	it('keeps the launched entry guard', () => {
		expect(strip(CLI_ENTRY_GUARD, ENTRY)).toBe(CLI_ENTRY_GUARD)
	})
})
