import { describe, expect, it } from 'vitest'
import { role_rules_files } from './role-rules-files'

describe('role_rules_files', () => {
	it('names a role file by its key under the kit-only directory, and reads the key back', () => {
		expect(role_rules_files.path_of('worker')).toBe('docs/maintainers/role-rules/worker.md')
		expect(role_rules_files.key_of(role_rules_files.file_name('worker'))).toBe('worker')
		expect(role_rules_files.key_of('notes.txt')).toBeUndefined()
	})

	it('lists the rules a written file names, in its order', () => {
		const text = '<!-- header -->\n\n- `batching`: fires → topic\n- `investigation`: x → y\nprose\n'

		expect(role_rules_files.listed_of(text)).toStrictEqual(['batching', 'investigation'])
	})
})
