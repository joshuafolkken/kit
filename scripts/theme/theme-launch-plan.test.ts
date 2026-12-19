import { describe, expect, it } from 'vitest'
import { theme_launch_plan, type LaunchState } from './theme-launch-plan'

// `theme:launch` plans only the steps a repository still lacks, so a run stopped part-way resumes by
// running the command again.

const PACKAGE_NAME = '@someone/josh-theme-sample'
const RELEASED_KIT = '1.3.0'
const PACK_SPEC = 'file:./.kit/kit.tgz'
const ALWAYS = ['push', 'labels', 'settings']

// A repository `theme:launch` has finished: kit from the registry, published twice, trusted.
const LAUNCHED: LaunchState = {
	theme: 'sample',
	package_name: PACKAGE_NAME,
	dirty_refusal: undefined,
	is_gh_signed_in: true,
	kit_spec: `>=${RELEASED_KIT}`,
	kit_installed: RELEASED_KIT,
	kit_latest: RELEASED_KIT,
	has_unmerged_wip: false,
	is_logged_in: true,
	is_published: true,
	has_origin: true,
	has_publish_workflow: true,
	release_count: 2,
	has_main_merge: true,
	is_main_protected: true,
}

// A repository fresh from the setup line, before its push to GitHub.
const FRESH: LaunchState = {
	...LAUNCHED,
	kit_spec: PACK_SPEC,
	kit_installed: '1.2.9',
	has_unmerged_wip: true,
	is_logged_in: false,
	is_published: false,
	has_origin: false,
	has_publish_workflow: false,
	release_count: 0,
	is_main_protected: false,
}

describe('theme_launch_plan.plan', () => {
	it('runs every step in order on a fresh repository', () => {
		expect(theme_launch_plan.plan(FRESH)).toEqual([
			'merge_wip',
			'kit_release',
			'login',
			'repository',
			'push',
			'labels',
			'publish',
			'sync',
			'settings',
			'trust',
			'release',
		])
	})

	it('keeps only the idempotent writes on a launched repository', () => {
		expect(theme_launch_plan.plan(LAUNCHED)).toEqual(ALWAYS)
	})

	it('resumes after the hand publish without logging pnpm in again', () => {
		const steps = theme_launch_plan.plan({ ...LAUNCHED, is_logged_in: false, release_count: 1 })

		expect(steps).toEqual([...ALWAYS, 'trust', 'release'])
	})

	// `josh release` exits 0 with nothing released while main has no merge, so planning it would
	// rerun it on every pass. npm shows trusted publishers only past browser 2FA, so the trust step
	// stays planned until `publish.yml` has released, its 409 counting as done.
	it('waits to release until a pull request has merged into main, trust still planned', () => {
		const steps = theme_launch_plan.plan({ ...LAUNCHED, release_count: 1, has_main_merge: false })

		expect(steps).toEqual([...ALWAYS, 'trust'])
	})
})

describe('theme_launch_plan.refusal', () => {
	it('refuses a dirty tree first', () => {
		const reason = theme_launch_plan.refusal({
			...FRESH,
			dirty_refusal: 'dirty',
			is_gh_signed_in: false,
		})

		expect(reason).toBe('dirty')
	})

	it('refuses without a GitHub CLI login', () => {
		expect(theme_launch_plan.refusal({ ...LAUNCHED, is_gh_signed_in: false })).toContain(
			'gh auth login',
		)
	})

	it('refuses a pack kit while the registry has no newer kit', () => {
		const state: LaunchState = { ...FRESH, kit_latest: FRESH.kit_installed }

		expect(theme_launch_plan.refusal(state)).toContain('Release kit first')
	})

	it('starts once the registry carries a newer kit', () => {
		expect(theme_launch_plan.refusal(FRESH)).toBeUndefined()
	})
})

// A rerun after `settings` created the `main` ruleset: a direct commit to main would be refused.
describe('theme_launch_plan.refusal — main protected by a ruleset', () => {
	it('refuses a wip fast-forward or a kit release commit, pointing at a pull request', () => {
		const wip = theme_launch_plan.refusal({ ...LAUNCHED, has_unmerged_wip: true })
		const kit = theme_launch_plan.refusal({
			...LAUNCHED,
			kit_spec: PACK_SPEC,
			kit_installed: '1.2.9',
		})

		expect(wip).toContain('Open a pull request from wip/sample')
		expect(kit).toContain('in a pull request')
	})

	it('starts when nothing would be committed to main directly', () => {
		expect(theme_launch_plan.refusal(LAUNCHED)).toBeUndefined()
	})
})

describe('theme_launch_plan.has_pull_request_rule', () => {
	it('reads a pull_request rule among the branch rules as protected, anything else as not', () => {
		expect(
			theme_launch_plan.has_pull_request_rule([{ type: 'deletion' }, { type: 'pull_request' }]),
		).toBe(true)
		expect(theme_launch_plan.has_pull_request_rule([{ type: 'deletion' }])).toBe(false)
		expect(theme_launch_plan.has_pull_request_rule(undefined)).toBe(false)
	})
})

describe('theme_launch_plan.theme_refusal', () => {
	it('accepts a josh-theme package, scoped or not', () => {
		expect(theme_launch_plan.theme_refusal(PACKAGE_NAME)).toBeUndefined()
		expect(theme_launch_plan.theme_refusal('josh-theme-sample')).toBeUndefined()
	})

	it('refuses any other package, and none', () => {
		expect(theme_launch_plan.theme_refusal('@joshuafolkken/kit')).toContain('is not one')
		expect(theme_launch_plan.theme_refusal(undefined)).toContain('josh-theme-<name>')
	})
})

describe('theme_launch_plan readers', () => {
	it('reads the theme of a package name', () => {
		expect(theme_launch_plan.theme_of(PACKAGE_NAME)).toBe('sample')
		expect(theme_launch_plan.theme_of('josh-theme-isac')).toBe('isac')
		expect(theme_launch_plan.theme_of('@someone/kit')).toBeUndefined()
	})

	it('reads owner/repo from a GitHub repository url', () => {
		const slug = 'someone/josh-theme-sample'

		expect(theme_launch_plan.repository_slug(`git+https://github.com/${slug}.git`)).toBe(slug)
		expect(theme_launch_plan.repository_slug(`git@github.com:${slug}.git`)).toBe(slug)
		expect(theme_launch_plan.repository_slug(undefined)).toBeUndefined()
	})

	it('counts published versions, not the created and modified keys', () => {
		const times = { created: 'c', modified: 'm', '0.1.0': 'a', '0.2.0': 'b' }

		expect(theme_launch_plan.release_count(times)).toBe(2)
		expect(theme_launch_plan.release_count(undefined)).toBe(0)
	})

	it('targets the minor of the registry kit', () => {
		expect(theme_launch_plan.kit_target('1.3.4')).toBe('>=1.3.0')
		expect(theme_launch_plan.is_kit_released('1.2.9', RELEASED_KIT)).toBe(true)
		expect(theme_launch_plan.is_kit_released(undefined, RELEASED_KIT)).toBe(false)
	})
})

describe('theme_launch_plan reports', () => {
	it('lists the planned steps, or says none is left', () => {
		expect(theme_launch_plan.plan_summary(['push'])).toBe('josh theme:launch will:\n  1. Push main')
		expect(theme_launch_plan.plan_summary([])).toContain('nothing left')
	})

	it('names the failed step, the steps done and the cause', () => {
		const report = theme_launch_plan.progress_report('publish', ['push'], 'E403')

		expect(report).toContain(`stopped at: ${theme_launch_plan.STEP_LABELS.publish}`)
		expect(report).toContain('Completed: Push main')
		expect(report).toContain('Cause: E403')
	})
})
