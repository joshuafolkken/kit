import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { PACKAGE_JSON } from '#scripts/lib/package-manifest'
import { z } from 'zod'

// **The eslint that is loaded is the project's own**, resolved upward from the project root exactly as
// the CLI shim is — so a consumer's configuration is calculated by the consumer's eslint against the
// consumer's config, never by whichever copy happens to sit beside this file. Shared by the line-limit
// report (`effective-limit.ts`) and the eslint input declaration (`eslint-reads.ts`).

const ESLINT_MODULE = 'eslint'

interface ConfigResolver {
	calculateConfigForFile: (file_path: string) => Promise<unknown>
}

// eslint's own camelCase name for the option, kept apart from the object that spells it.
const CONFIG_FILE_OPTION = 'overrideConfigFile'

type ResolverOptions = { cwd: string } & Partial<Record<typeof CONFIG_FILE_OPTION, string>>
type ResolverConstructor = new (options: ResolverOptions) => ConfigResolver

// The module is imported from a path computed at runtime, so its shape is checked rather than assumed:
// a build that no longer exports `ESLint` answers `undefined` instead of throwing past the caller.
const module_schema = z.object({
	ESLint: z.custom<ResolverConstructor>((value) => typeof value === 'function'),
})

// Every failure — no eslint there, a build without the export, a config that throws while loading — is
// the same answer, `undefined`; each caller decides what that means for it.
async function resolver_for(
	project_root: string,
	config_file?: string,
): Promise<ConfigResolver | undefined> {
	try {
		const require_from = createRequire(path.join(project_root, PACKAGE_JSON))
		const loaded: unknown = await import(pathToFileURL(require_from.resolve(ESLINT_MODULE)).href)
		const eslint_module = module_schema.parse(loaded)

		return new eslint_module.ESLint({
			cwd: project_root,
			...(config_file !== undefined && { [CONFIG_FILE_OPTION]: config_file }),
		})
	} catch {
		return undefined
	}
}

const project_eslint = {
	resolver_for,
}

export { project_eslint }
export type { ConfigResolver }
