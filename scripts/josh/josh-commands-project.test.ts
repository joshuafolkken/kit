import { describe, expect, it } from 'vitest'
import { PROJECT_COMMANDS } from './josh-commands-project'

describe('PROJECT_COMMANDS', () => {
	it('declares the network for `sync`, which reads the repository and creates its labels', () => {
		expect(PROJECT_COMMANDS['sync']?.reference).toContainEqual(expect.arrayContaining(['network']))
	})
})
