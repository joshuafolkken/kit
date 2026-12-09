import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { esm_bundle } from '#scripts/build/esm-bundle'

// `theme:build [--watch]`: a theme add-on repository's `src/index.ts` and everything it imports
// bundled into the one `dist/index.js` its package exports — the file `run:board` loads. Kit's
// `@joshuafolkken/kit/theme` stays an import the host redirects to its own copy. `--watch` rebuilds on
// every change until interrupted.

const ENTRY = path.join('src', 'index.ts')
const OUTFILE = path.join('dist', 'index.js')
const ARGV_OFFSET = 2
const USAGE = 'usage: josh theme:build [--watch]'

function is_watch(argv: ReadonlyArray<string>): boolean | undefined {
	try {
		const { values } = parseArgs({
			args: [...argv],
			strict: true,
			options: { watch: { type: 'boolean' } },
		})

		return values.watch === true
	} catch {
		return undefined
	}
}

async function build_theme(root: string, is_watching: boolean): Promise<void> {
	const [entry, outfile] = [path.join(root, ENTRY), path.join(root, OUTFILE)]

	if (is_watching) {
		await esm_bundle.watch(entry, outfile)
		console.info(`theme:build: watching ${ENTRY} → ${OUTFILE} (Ctrl-C to stop)`)

		return
	}

	await esm_bundle.bundle(entry, outfile)
	console.info(`theme:build: ${OUTFILE} built`)
}

async function main(
	argv: ReadonlyArray<string> = process.argv.slice(ARGV_OFFSET),
	root: string = process.cwd(),
): Promise<number> {
	const is_watching = is_watch(argv)

	if (is_watching === undefined) {
		console.error(USAGE)

		return 1
	}

	await build_theme(root, is_watching)

	return 0
}

async function run(): Promise<void> {
	process.exitCode = await main()
}

const theme_build = { main }

if (process.argv[1] === fileURLToPath(import.meta.url)) await run()

export { theme_build }
