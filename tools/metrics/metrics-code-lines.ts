import path from 'node:path'
import type { LineRuleOptions } from '#scripts/lines/effective-limit'
import { line_budget } from '#scripts/lines/line-budget'
import { metrics_line_cache, type LineStore } from './metrics-line-cache'

// The code-line count `josh metrics` totals, asked of Oxlint's own `max-lines` through the probe
// `josh lines` uses (`line_budget.oxlint_counts`), so there is one way to count a line.
//
// **Every tree is counted under the probe's one-rule configuration, never its own.** The merge-base's
// tree borrows this checkout's `node_modules` (`base-tree.ts`), so its own lint configuration may name
// a package the branch dropped and fail to load.

const NO_CODE_LINES = 0
// The ruler is the metric's own, not the lint config's: kit sets no file line limit
// (joshuafolkken/kit#9524), so no config entry is left to read the skips from. They are the ones the
// file cap used, and `max` is the probe's to overwrite, so the stored counts keep their keys.
const CODE_LINE_RULER: LineRuleOptions = { max: 300, skipBlankLines: true, skipComments: true }
// This checkout's ruler keys the stored counts (`metrics-line-cache.ts`), whatever tree is counted.
const RULER_ROOT = path.resolve(import.meta.dirname, '..', '..')

// At `max: 0` a file Oxlint is silent on holds no code line.
async function group_counts(
	root: string,
	group: { options: LineRuleOptions; paths: Array<string> },
): Promise<ReadonlyMap<string, number>> {
	const counted = await line_budget.oxlint_counts(group, root)

	return new Map(group.paths.map((file) => [file, counted.get(file) ?? NO_CODE_LINES]))
}

async function fresh_counts(
	options: ReadonlyMap<string, LineRuleOptions>,
	root: string,
): Promise<ReadonlyMap<string, number>> {
	const groups = [...line_budget.grouped(options).values()]
	const counted = await Promise.all(groups.map(async (group) => await group_counts(root, group)))

	return new Map(counted.flatMap((counts) => [...counts]))
}

function keyed(options: ReadonlyMap<string, LineRuleOptions>): ReadonlyMap<string, string> {
	const keys = [...options].map(([file, rule]) => [file, metrics_line_cache.entry_key(file, rule)])

	return new Map(keys.filter((pair): pair is [string, string] => pair[1] !== undefined))
}

// The entries a fresh count adds to the store, by the key each counted file was read under.
function fresh_entries(
	keys: ReadonlyMap<string, string>,
	counted: ReadonlyMap<string, number>,
): ReadonlyMap<string, number> {
	return new Map(
		[...counted].flatMap(([file, count]) => {
			const key = keys.get(file)

			return key === undefined ? [] : [[key, count] as const]
		}),
	)
}

// Only the files the store holds no count for go to Oxlint; the answer keeps the order the files were
// asked in, whichever side each count came from.
async function stored_counts(
	options: ReadonlyMap<string, LineRuleOptions>,
	root: string,
	store: LineStore,
): Promise<ReadonlyMap<string, number>> {
	const keys = keyed(options)
	const stored = store.load()
	const cached = new Map(
		[...keys].flatMap(([file, key]) => {
			const count = stored.get(key)

			return count === undefined ? [] : [[file, count] as const]
		}),
	)
	const counted = await fresh_counts(
		new Map([...options].filter(([file]) => !cached.has(file))),
		root,
	)

	store.save(fresh_entries(keys, counted))

	return new Map(
		[...options.keys()].flatMap((file) => {
			const count = cached.get(file) ?? counted.get(file)

			return count === undefined ? [] : [[file, count] as const]
		}),
	)
}

// Keyed by the absolute path each file was asked under. An Oxlint run that leaves no report throws, so
// it can never read as a tree with no code.
async function code_line_counts(
	file_paths: ReadonlyArray<string>,
	root: string,
	store: LineStore = metrics_line_cache.ruler_store(RULER_ROOT),
): Promise<ReadonlyMap<string, number>> {
	const options = new Map(file_paths.map((file) => [file, CODE_LINE_RULER]))

	return await stored_counts(options, root, store)
}

const metrics_code_lines = { code_line_counts }

export { metrics_code_lines }
