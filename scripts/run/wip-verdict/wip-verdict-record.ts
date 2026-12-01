// joshuafolkken/kit#9236: the verification verdicts of a finished `wip/<name>` branch, kept where every
// worktree of the repository reads them. **The record is a claim, never the evidence**: a reader
// recomputes its own tree, inputs and branch and uses the record only where all three agree, so a file
// copied to another name or another place carries nothing.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { git_common_directory } from '#scripts/git/git-common-directory'
import { atomic_write } from '#scripts/lib/atomic-write'
import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'

const DIRECTORY = path.join('josh', 'wip-verdicts')
const SHORT_LENGTH = 12

const TREE = z.string().regex(/^[0-9a-f]{40,64}$/u)

const IDENTITY = z.object({
	tree: TREE,
	inputs: z.string().min(1),
	branch: z.string().startsWith('wip/'),
})

const ROUNDS = z.int().positive()
const TEXTS = z.array(z.string())

const RECORD = IDENTITY.extend({
	gate: z.object({ taken_at: z.string().min(1), checks: TEXTS }),
	review: z.object({ rounds: ROUNDS, findings: TEXTS }),
	created_at: z.string().min(1),
})

type VerdictIdentity = z.infer<typeof IDENTITY>
type VerdictRecord = z.infer<typeof RECORD>
type VerdictRead = { record: VerdictRecord } | { miss: string }

function short(tree: string): string {
	return tree.slice(0, SHORT_LENGTH)
}

function path_of(tree: string, common = git_common_directory.repository()): string | undefined {
	return common === undefined ? undefined : path.join(common, DIRECTORY, `${tree}.json`)
}

function text_of(source: string): string | undefined {
	try {
		return readFileSync(source, 'utf8')
	} catch {
		return undefined
	}
}

// Why the record does not describe this tree; `undefined` once every field recomputed here agrees.
function mismatch(record: VerdictIdentity, here: VerdictIdentity): string | undefined {
	if (record.tree !== here.tree) {
		return `the record is for tree ${short(record.tree)}, this tree is ${short(here.tree)}`
	}

	if (record.branch !== here.branch) return `the record is for ${record.branch}, not ${here.branch}`
	if (record.inputs !== here.inputs) return 'a checked tool or environment variable changed'

	return undefined
}

function parsed(text: string, here: VerdictIdentity): VerdictRead {
	const result = RECORD.safeParse(json_value.parse_or_undefined(text))

	if (!result.success) return { miss: `the record for tree ${short(here.tree)} is unreadable` }

	const miss = mismatch(result.data, here)

	return miss === undefined ? { record: result.data } : { miss }
}

function read(here: VerdictIdentity, common?: string): VerdictRead {
	const source = path_of(here.tree, common)
	const text = source === undefined ? undefined : text_of(source)

	if (text === undefined) return { miss: `no record for tree ${short(here.tree)}` }

	return parsed(text, here)
}

function write(record: VerdictRecord, common?: string): string | undefined {
	const target = path_of(record.tree, common)

	if (target !== undefined) {
		atomic_write.replace_file(target, `${JSON.stringify(RECORD.parse(record), undefined, '\t')}\n`)
	}

	return target
}

const wip_verdict_record = { path_of, read, short, write }

export type { VerdictIdentity, VerdictRead, VerdictRecord }
export { wip_verdict_record }
