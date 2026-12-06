import type { ESLint } from 'eslint'

// `calculateConfigForFile` answers undefined for a file no config covers; every test that resolves a
// config probes a covered file, so an undefined answer is a broken fixture, stopped here by name.
async function config_for_file(linter: ESLint, file: string): Promise<ESLint.CalculatedConfig> {
	const config = await linter.calculateConfigForFile(file)

	if (config === undefined) throw new Error(`No ESLint config covers ${file}`)

	return config
}

export { config_for_file }
