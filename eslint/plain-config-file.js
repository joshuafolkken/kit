import { existsSync } from 'node:fs'
import path from 'node:path'

// ESLint's own lookup order, without the TypeScript names: ESLint loads those through `jiti`, whose
// module resolution a plain `import()` does not share.
const CONFIG_FILE_NAMES = ['eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs']

// The directory's own eslint config when a plain `import()` loads it as ESLint would.
function locate(directory) {
	return CONFIG_FILE_NAMES.map((name) => path.join(directory, name)).find((file) =>
		existsSync(file),
	)
}

export const plain_config_file = { locate }
