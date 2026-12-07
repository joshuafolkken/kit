import path from 'node:path'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import { project_eslint, type ConfigResolver } from '#scripts/lint/project-eslint'

// **Whether eslint lints a path, asked of eslint itself** (joshuafolkken/kit#9492): a path its flat
// config applies no configuration to (`calculateConfigForFile` answers `undefined`) is not one of its
// inputs. Every other answer — a configuration, an error, an eslint that cannot be loaded — keeps the
// path an input: the declarations over-approximate, never under (`verification-inputs.ts`).

type ResolverLoader = (root: string) => Promise<ConfigResolver | undefined>

const resolvers_by_root = new Map<string, Promise<ConfigResolver | undefined>>()

// One resolver per root: the configuration loads once; every later path is a lookup.
async function cached_resolver(
	root: string,
	load: ResolverLoader,
): Promise<ConfigResolver | undefined> {
	const cached = resolvers_by_root.get(root) ?? load(root)

	resolvers_by_root.set(root, cached)

	return await cached
}

async function is_linted(resolver: ConfigResolver, absolute: string): Promise<boolean> {
	try {
		return (await resolver.calculateConfigForFile(absolute)) !== undefined
	} catch {
		return true
	}
}

async function is_input_in(relative: string, root: string, load: ResolverLoader): Promise<boolean> {
	const resolver = await cached_resolver(root, load)

	if (resolver === undefined) return true

	return await is_linted(resolver, path.join(root, relative))
}

// The declaration's `is_input`: the repository's own eslint, from the repository root.
async function is_eslint_input(relative: string): Promise<boolean> {
	return await is_input_in(relative, PROJECT_ROOT, project_eslint.resolver_for)
}

const eslint_reads = {
	is_eslint_input,
	is_input_in,
}

export { eslint_reads }
