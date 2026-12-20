import { repo_discovery } from '#scripts/discovery/repo-discovery'
import { gh_spawn } from '#scripts/gh/gh-spawn'
import { pnpm_reach } from '#scripts/lib/pnpm-reach'
import { repo_apply } from '#scripts/repo/repo-apply'
import { ruleset_check } from '#scripts/repo/ruleset-check'
import { safe_chain_local_version } from '#scripts/safe-chain/local-version'
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { doctor } from './doctor'
import { doctor_io, type GitTopLevel } from './doctor-io'
import { doctor_logic } from './doctor-logic'

// A source-text guard proves the call was written, not that it runs. `josh doctor` is the diagnostic
// a user reaches for when npm advisories are not arriving, so this drives `main` and asserts the
// report actually executes — an early return or a conditional that skipped it would fail here while
// leaving the text guard green (joshuafolkken/kit#805).
const JOSH_PATH = '/Users/example/Library/pnpm/bin/josh'
const PNPM_VERSION = '12.11.2'
const REPO = 'joshuafolkken/kit'
const TOP_LEVEL = '/Users/example/project'
const INSIDE: GitTopLevel = { state: 'inside', top_level: TOP_LEVEL }
const OUTSIDE: GitTopLevel = { state: 'outside' }
const UNDETERMINED: GitTopLevel = { state: 'undetermined' }
const DISCOVER = 'discover_repositories'
const APP_KIT_KEY = 'joshuafolkken/app-kit'

// Stubbed rather than left to call through: a regression of a gate would otherwise spawn live
// `gh api` reads from the unit suite instead of failing cleanly (joshuafolkken/kit#1353).
function spy_report(): MockInstance<typeof repo_apply.report_repo_settings_section> {
	return vi.spyOn(repo_apply, 'report_repo_settings_section').mockReturnValue([])
}

// Every gate shut, so a case can open exactly the one it is about.
function close_gates(): void {
	vi.spyOn(doctor_io, 'has_distributed_dependabot_config').mockReturnValue(false)
	vi.spyOn(doctor_io, 'has_auto_merge_workflow').mockReturnValue(false)
	vi.spyOn(ruleset_check, 'expected_in').mockReturnValue([])
}

// The IO the report reads from, all stubbed: `doctor` otherwise spawns `which`, `pnpm bin -g` and
// `git` from the unit suite, and scans the real parent directory of the checkout it runs in.
function stub_doctor_io(): void {
	vi.spyOn(doctor_io, 'resolve_path_josh').mockReturnValue(JOSH_PATH)
	vi.spyOn(doctor_io, 'resolve_pnpm_global_josh').mockReturnValue(JOSH_PATH)
	vi.spyOn(doctor_io, 'probe_pnpm').mockReturnValue({ state: 'found', version: PNPM_VERSION })
	vi.spyOn(doctor_io, 'resolve_git_top_level').mockReturnValue(INSIDE)
	// The gate is the distributed `.github/dependabot.yml`; present unless a case says otherwise.
	vi.spyOn(doctor_io, 'has_distributed_dependabot_config').mockReturnValue(true)
	// The second gate, joshuafolkken/kit#834's distributed auto-merge workflow. Stubbed absent by
	// default; the cases that care about it turn it on.
	vi.spyOn(doctor_io, 'has_auto_merge_workflow').mockReturnValue(false)
	// Stubbed rather than left to call through: without this the suite would scan the real parent
	// directory of the checkout it runs in, making the result depend on the machine.
	vi.spyOn(repo_discovery, 'discover_repositories').mockReturnValue(new Map())
	// Stubbed so the suite never spawns the machine's own `safe-chain --version`.
	vi.spyOn(safe_chain_local_version, 'report_local_version').mockReturnValue(undefined)
}

beforeEach(() => {
	vi.resetAllMocks()
	vi.restoreAllMocks()
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	stub_doctor_io()
	// The workflow gate reads the workflows on disk, and the undetermined case falls back to this very
	// checkout, which has them — so it is stubbed shut and the cases that care about it open it
	// (joshuafolkken/kit#3012).
	vi.spyOn(ruleset_check, 'expected_in').mockReturnValue([])
	spy_report()
	// The repository name is resolved as the report's argument, so it is evaluated even when the
	// report itself is stubbed — without this the suite would spawn a real `gh repo view`.
	vi.spyOn(gh_spawn, 'get_repo_name_with_owner_within').mockReturnValue(REPO)
})

describe('josh doctor', () => {
	it('reports the repository settings once', () => {
		const report = spy_report()

		doctor.main()

		expect(report).toHaveBeenCalledTimes(1)
	})

	// The network call runs last so an unreachable `gh` cannot hold up the local diagnosis, which is
	// the part a user with a broken install actually needs.
	it('completes the PATH diagnosis before the network check', () => {
		const order: Array<string> = []

		vi.spyOn(console, 'info').mockImplementation((line: unknown) => {
			if (typeof line === 'string' && line.includes('PATH shadowing')) order.push('path')
		})
		vi.spyOn(repo_apply, 'report_repo_settings_section').mockImplementation(() => {
			order.push('network')

			return []
		})

		doctor.main()

		expect(order).toStrictEqual(['path', 'network'])
	})
})

function printed_lines(): Array<string> {
	const lines: Array<string> = []

	vi.spyOn(console, 'info').mockImplementation((line: unknown) => {
		lines.push(String(line))
	})
	doctor.main()

	return lines
}

// joshuafolkken/kit#3712: a gate run without `pnpm` on its PATH failed every check with nothing
// printed; `doctor` is where a user can learn it first.
// joshuafolkken/kit#7597: a safe-chain too old to read the `.aikido` age exclusions is reported.
describe('josh doctor — the local safe-chain version', () => {
	it('runs the safe-chain version check', () => {
		const report = vi
			.spyOn(safe_chain_local_version, 'report_local_version')
			.mockReturnValue(undefined)

		doctor.main()

		expect(report).toHaveBeenCalledOnce()
	})
})

describe('josh doctor — whether pnpm can be started', () => {
	it('prints the version of the pnpm this process reaches, and no warning', () => {
		const lines = printed_lines()

		expect(lines).toContain(`  pnpm:        ${PNPM_VERSION}`)
		expect(lines).not.toContain(`⚠ ${pnpm_reach.NOT_ON_PATH_NOTICE}`)
	})

	it('warns, with where to fix it, when pnpm is not on PATH', () => {
		vi.spyOn(doctor_io, 'probe_pnpm').mockReturnValue({ state: 'missing' })
		const lines = printed_lines()

		expect(lines).toContain('  pnpm:        (not on PATH)')
		expect(lines).toContain(`⚠ ${pnpm_reach.NOT_ON_PATH_NOTICE}`)
	})

	// Only a spawn that found no executable proves pnpm is off PATH.
	it('does not claim pnpm is off PATH when it started and failed', () => {
		vi.spyOn(doctor_io, 'probe_pnpm').mockReturnValue({ state: 'unknown' })
		const lines = printed_lines()

		expect(lines).toContain('  pnpm:        (unknown)')
		expect(lines).not.toContain(`⚠ ${pnpm_reach.NOT_ON_PATH_NOTICE}`)
	})
})

// `doctor` diagnoses the global install and is routinely run from a home directory or from a clone
// of an unrelated project. Applicability is decided locally so it does not depend on `gh` working.
describe('josh doctor — where the report applies', () => {
	// A repository that never received a kit artifact has no such prerequisite, and a report aimed at
	// it would describe someone else's repository.
	it('resolves the config from the repository root, not the working directory', () => {
		const has_config = vi
			.spyOn(doctor_io, 'has_distributed_dependabot_config')
			.mockReturnValue(true)

		doctor.main()

		// Bounded to the repository root, so a nested repository does not inherit a parent's config.
		expect(has_config).toHaveBeenCalledWith(TOP_LEVEL, TOP_LEVEL)
	})

	// An undetermined root must still be gated, or a missing `git` would warn about a nonexistent
	// repository from a home directory.
	it('still applies the gates when git cannot answer', () => {
		vi.spyOn(doctor_io, 'resolve_git_top_level').mockReturnValue(UNDETERMINED)
		close_gates()
		const report = spy_report()

		doctor.main()

		expect(report).not.toHaveBeenCalled()
	})

	it('skips the report when no kit artifact is present', () => {
		close_gates()
		const report = spy_report()

		doctor.main()

		expect(report).not.toHaveBeenCalled()
	})
})

// The gates are independent: a consumer synced before #834 has the Dependabot config and no
// auto-merge workflow, and a repository may carry only a distributed check workflow
// (joshuafolkken/kit#834, joshuafolkken/kit#3012).
describe('josh doctor — which artifact opens the report', () => {
	it('reports from the repository root when only the auto-merge workflow is present', () => {
		close_gates()
		vi.spyOn(doctor_io, 'has_auto_merge_workflow').mockReturnValue(true)
		const report = spy_report()

		doctor.main()

		expect(report).toHaveBeenCalledWith(REPO, TOP_LEVEL)
	})

	it('reports from the repository root when only a distributed workflow is present', () => {
		close_gates()
		vi.spyOn(ruleset_check, 'expected_in').mockReturnValue(['Checks'])
		const report = spy_report()

		doctor.main()

		expect(report).toHaveBeenCalledWith(REPO, TOP_LEVEL)
	})

	it('bounds the auto-merge gate to the repository root, so a nested repository inherits nothing', () => {
		const has_workflow = vi.spyOn(doctor_io, 'has_auto_merge_workflow').mockReturnValue(true)

		doctor.main()

		expect(has_workflow).toHaveBeenCalledWith(TOP_LEVEL, TOP_LEVEL)
	})
})

describe('josh doctor — when the answer is undetermined', () => {
	it('skips the report when git proves there is no repository', () => {
		vi.spyOn(doctor_io, 'resolve_git_top_level').mockReturnValue(OUTSIDE)
		vi.spyOn(doctor_io, 'has_auto_merge_workflow').mockReturnValue(true)
		const report = spy_report()

		doctor.main()

		expect(report).not.toHaveBeenCalled()
	})

	// The counterpart to the skip: a missing or failing `git` must leave the check running, because
	// an undetermined answer reported as silence is the false all-clear the feature exists to remove.
	it('still reports when git cannot answer but the config is present', () => {
		vi.spyOn(doctor_io, 'resolve_git_top_level').mockReturnValue(UNDETERMINED)
		vi.spyOn(doctor_io, 'has_distributed_dependabot_config').mockReturnValue(true)
		const report = spy_report()

		doctor.main()

		expect(report).toHaveBeenCalledTimes(1)
	})

	// The counterpart: inside a repository a failed lookup must surface as `could not be read`, not
	// as silence — silence is the false all-clear joshuafolkken/kit#805 exists to remove.
	it('still reports inside a work tree when the repository lookup fails', () => {
		vi.spyOn(gh_spawn, 'get_repo_name_with_owner_within').mockReturnValue(undefined)
		const report = spy_report()

		doctor.main()

		expect(report).toHaveBeenCalledWith(undefined, TOP_LEVEL)
	})

	it('still reports the settings when the PATH josh is shadowed', () => {
		vi.spyOn(doctor_io, 'resolve_path_josh').mockReturnValue('/usr/local/bin/josh')
		const report = spy_report()

		doctor.main()

		expect(report).toHaveBeenCalledTimes(1)
	})
})

describe('josh doctor — bounded lookup', () => {
	// `doctor` writes nothing, so the repository lookup must return promptly; the unbounded variant
	// would defeat the timeout on the query that follows it (joshuafolkken/kit#805).
	it('uses the bounded repository lookup, never the unbounded one', () => {
		const bounded = vi.spyOn(gh_spawn, 'get_repo_name_with_owner_within').mockReturnValue(REPO)
		const unbounded = vi.spyOn(gh_spawn, 'get_repo_name_with_owner')

		doctor.main()

		expect(bounded).toHaveBeenCalledTimes(1)
		expect(unbounded).not.toHaveBeenCalled()
	})
})

// The repository name costs a `gh repo view` round trip. It is resolved once however many gates are
// open, and not at all when none is.
describe('josh doctor — one repository lookup', () => {
	it('resolves the repository once when every gate is open', () => {
		vi.spyOn(doctor_io, 'has_auto_merge_workflow').mockReturnValue(true)
		vi.spyOn(ruleset_check, 'expected_in').mockReturnValue(['Checks'])
		const resolve = vi.spyOn(gh_spawn, 'get_repo_name_with_owner_within').mockReturnValue(REPO)

		doctor.main()

		expect(resolve).toHaveBeenCalledTimes(1)
	})

	it('never spawns the lookup when no gate is open', () => {
		close_gates()
		const resolve = vi.spyOn(gh_spawn, 'get_repo_name_with_owner_within').mockReturnValue(REPO)

		doctor.main()

		expect(resolve).not.toHaveBeenCalled()
	})
})

describe('josh doctor — the discovered repository map', () => {
	it('prints the map for the repository it is standing in', () => {
		const discover = vi
			.spyOn(repo_discovery, DISCOVER)
			.mockReturnValue(new Map([[APP_KIT_KEY, '/Users/example/app-kit']]))
		const info = vi.spyOn(console, 'info')

		doctor.main()

		expect(discover).toHaveBeenCalledWith(TOP_LEVEL)
		expect(info.mock.calls.flat().join('\n')).toContain(APP_KIT_KEY)
	})

	it('says so rather than staying silent when nothing was discovered', () => {
		vi.spyOn(repo_discovery, DISCOVER).mockReturnValue(new Map())
		const info = vi.spyOn(console, 'info')

		doctor.main()

		expect(info.mock.calls.flat().join('\n')).toContain(doctor_logic.NO_REPOSITORIES_FOUND)
	})

	it('prints no map from outside a repository, where there is no owner to anchor it', () => {
		vi.spyOn(doctor_io, 'resolve_git_top_level').mockReturnValue(OUTSIDE)
		const discover = vi.spyOn(repo_discovery, DISCOVER)
		const info = vi.spyOn(console, 'info')

		doctor.main()

		expect(discover).not.toHaveBeenCalled()
		expect(info.mock.calls.flat().join('\n')).not.toContain(doctor_logic.REPOSITORY_MAP_HEADING)
	})

	it('prints no map when git could not tell where the repository is', () => {
		vi.spyOn(doctor_io, 'resolve_git_top_level').mockReturnValue(UNDETERMINED)
		const discover = vi.spyOn(repo_discovery, DISCOVER)

		doctor.main()

		expect(discover).not.toHaveBeenCalled()
	})
})
