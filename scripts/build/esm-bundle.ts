import { build, context, type BuildContext, type BuildOptions } from 'esbuild'

// One ESM file for Node from one entry. `packages: 'external'` keeps bare imports as runtime imports
// the consumer resolves — kit's library builds leave js-yaml, execa, zod, … to kit's own node_modules,
// and a theme add-on leaves `@joshuafolkken/kit/theme` to the host, which redirects it to its own copy
// — while relative and `#scripts/*` imports are inlined.
function bundle_options(entry_point: string, outfile: string): BuildOptions {
	return {
		entryPoints: [entry_point],
		outfile,
		bundle: true,
		platform: 'node',
		format: 'esm',
		target: 'node22',
		packages: 'external',
	}
}

async function bundle(entry_point: string, outfile: string): Promise<void> {
	await build(bundle_options(entry_point, outfile))
}

// The same bundle rebuilt on every change under the entry's graph, until the returned context is
// disposed.
async function watch(entry_point: string, outfile: string): Promise<BuildContext> {
	const watcher = await context(bundle_options(entry_point, outfile))

	await watcher.watch()

	return watcher
}

const esm_bundle = { bundle, watch }

export { esm_bundle }
