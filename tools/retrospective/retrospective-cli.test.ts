import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { observation_ledger } from '#scripts/observations/observation-ledger'
import { review_record_store_fixture } from '#scripts/review/review-record-store-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// joshuafolkken/kit#2919: the ledger is a directory of one file per issue, and the retrospective
// counts every file in it from the work tree on disk — a line one lane's pull request has not merged
// yet is still a line the retrospective sees.

const make_directory = temporary_directory('suite')
const scratch = make_directory('retrospective-cli-test-')
const LEDGER = path.join(scratch, observation_ledger.ledger_file(1))
const OTHER_LEDGER = path.join(scratch, observation_ledger.ledger_file(2))
const LINE =
	'- k:lane-ledger-line-unmerged | d1 | 2026-09-24 | pnpm josh run:tail | A lane appended this line before its merge'
const OTHER_LINE =
	'- k:another-lane-line | d1 | 2026-09-24 | pnpm josh run:tail | A second lane appended this one'
const { DEFECT_LINE } = vi.hoisted(() => ({ DEFECT_LINE: 'Defects (last 7 days): none' }))

vi.mock('#scripts/run/carry/run-carry', () => ({
	run_carry: { repository_directory: vi.fn().mockResolvedValue(undefined) },
}))
vi.mock('#tools/cost/cost-run-tree', () => ({ cost_run_tree: { load: vi.fn(() => undefined) } }))
vi.mock('#tools/cost-audit/cost-audit-cli', () => ({
	cost_audit_cli: { summary: vi.fn().mockResolvedValue('Cost audit (7d): $0.0000') },
}))
vi.mock('#scripts/issue/defect-report-cli', () => ({
	defect_report_cli: { digest: vi.fn().mockResolvedValue([DEFECT_LINE]) },
}))

const { retrospective_cli } = await import('./retrospective-cli')

beforeEach(() => {
	vi.restoreAllMocks()
	review_record_store_fixture.kept_root(scratch)
})

describe('retrospective_cli.gather — the ledger is read from the files on disk', () => {
	it('counts the lines of every issue file in the directory', async () => {
		mkdirSync(path.dirname(LEDGER), { recursive: true })
		writeFileSync(LEDGER, `${LINE}\n`)
		writeFileSync(OTHER_LEDGER, `${OTHER_LINE}\n`)

		const inputs = await retrospective_cli.gather(scratch)

		expect(inputs.observations).toStrictEqual([LINE, OTHER_LINE])
		expect(inputs.defects).toStrictEqual([DEFECT_LINE])
	})

	it('reads an absent ledger as no observations rather than failing', async () => {
		rmSync(path.dirname(LEDGER), { force: true, recursive: true })

		const inputs = await retrospective_cli.gather(scratch)

		expect(inputs.observations).toStrictEqual([])
	})
})

// joshuafolkken/kit#9509: the review round records moved out of the ledger into the local store.
describe('retrospective_cli.gather — the review counts come from the review record store', () => {
	it('counts the store records and ignores a review line left in the ledger', async () => {
		mkdirSync(path.dirname(LEDGER), { recursive: true })
		writeFileSync(LEDGER, '- rf:tests | low | a.ts | 2026-09-22 | #1\n')
		review_record_store_fixture.recorded_root(
			scratch,
			1,
			'- rf:bug-risks | medium | a.ts | 2026-09-22 | #1\n- rf:none | none | - | 2026-09-22 | #1\n',
		)

		const inputs = await retrospective_cli.gather(scratch)

		expect(inputs.findings).toStrictEqual([{ category: 'bug-risks', count: 1 }])
		expect(inputs.zero_rounds).toBe(1)
	})
})
