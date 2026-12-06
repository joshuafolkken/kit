import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'
import { config_for_file } from './eslint-config-for-file'

const RULE_ID = 'no-console'

function create_linter(): ESLint {
	return new ESLint({
		overrideConfigFile: true,
		overrideConfig: { files: ['**/*.ts'], rules: { [RULE_ID]: 'error' } },
	})
}

describe('config_for_file', () => {
	it('returns the config a covered file resolves to', async () => {
		const config = await config_for_file(create_linter(), 'probe.ts')

		expect(config.rules).toHaveProperty(RULE_ID)
	})

	it('stops on a file no config covers, naming the file', async () => {
		await expect(config_for_file(create_linter(), 'probe.md')).rejects.toThrow(
			'No ESLint config covers probe.md',
		)
	})
})
