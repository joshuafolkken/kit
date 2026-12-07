import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { changed_paths } from '#scripts/git/changed-paths'
import type { observation_ledger_home } from '#scripts/observations/observation-ledger-home'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { review_finding_ledger } from './review-finding-ledger'
import { review_record_cli } from './review-record-cli'
import { review_record_store } from './review-record-store'
import { review_record_store_fixture } from './review-record-store-fixture'

vi.mock('#scripts/observations/observation-ledger-home', async (original) => {
	const actual = await original<{ observation_ledger_home: typeof observation_ledger_home }>()

	return { observation_ledger_home: { ...actual.observation_ledger_home, ledger_root: vi.fn() } }
})

const changed_mock = vi.hoisted(() => vi.fn())

vi.mock('#scripts/git/changed-paths', async (original) => {
	const actual = await original<{ changed_paths: typeof changed_paths }>()

	return { changed_paths: { ...actual.changed_paths, read_changed_paths: changed_mock } }
})

const make_directory = temporary_directory('suite')
const TEST_DIR = make_directory('review-record-interaction-')
const NOW = new Date('2026-09-22T00:00:00Z')
const ISSUE = 4276
const INTERACTION_FLAG = '--interaction'
const ISSUE_FLAG = ['--issue', String(ISSUE)]
const CHECK_ARGV = ['--check', INTERACTION_FLAG, ...ISSUE_FLAG]

afterEach(() => {
	vi.restoreAllMocks()
})

// A checkout keeping the ledger, whose store holds only `/code-review`'s zero-finding round.
function code_only_root(name: string): string {
	const line = review_finding_ledger.zero_round_line('2026-09-22', ISSUE)

	return review_record_store_fixture.recorded_root(path.join(TEST_DIR, name), ISSUE, `${line}\n`)
}

async function quietly(run: () => Promise<number>): Promise<number> {
	const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
	const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
	const code = await run()

	info.mockRestore()
	error.mockRestore()

	return code
}

describe('review_record_cli.run — the interaction review', () => {
	it('records a clean pass as a zero-finding `- ri:` line', async () => {
		const root = code_only_root('record')

		expect(
			await quietly(
				async () => await review_record_cli.run([...ISSUE_FLAG, INTERACTION_FLAG], NOW, root),
			),
		).toBe(0)
		expect(readFileSync(review_record_store.file_path(ISSUE), 'utf8')).toContain(
			'- ri:none | none | - | 2026-09-22 | #4276',
		)
	})

	it('refuses `--check` when the change is due and only `/code-review` is recorded', async () => {
		changed_mock.mockResolvedValue(['scripts/run/x.ts'])

		expect(
			await quietly(
				async () => await review_record_cli.run(CHECK_ARGV, NOW, code_only_root('due')),
			),
		).toBe(1)
	})

	it('passes `--check` when the change touches no run tooling', async () => {
		changed_mock.mockResolvedValue(['scripts/review/x.ts'])

		expect(
			await quietly(
				async () => await review_record_cli.run(CHECK_ARGV, NOW, code_only_root('not-due')),
			),
		).toBe(0)
	})
})
