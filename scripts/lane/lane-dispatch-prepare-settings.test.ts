import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { agent_diagnostics } from '#scripts/agent/agent-diagnostics'
import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { git_command } from '#scripts/git/git-command'
import { PACKAGE_JSON } from '#scripts/lib/package-manifest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_dispatch_prepare } from './lane-dispatch-prepare'
import type { LaneInfo } from './lane-registry'
import { lane_transition_guards } from './lane-transition-guards'

// joshuafolkken/kit#9576: the lane's uncommitted josh.worker is its work under test, not the launch's.

const ISSUE = '9576'
const LANES = 'josh-test-lanes'
const LANE_DIRECTORY = path.join(os.tmpdir(), LANES, `${ISSUE}-settings-lane`)
const PRIMARY_DIRECTORY = path.join(os.tmpdir(), LANES, `${ISSUE}-settings-primary`)
const SONNET = { name: 'sonnet', model: 'claude-sonnet-5-5', effort: 'medium', when: 'A brief' }
// A profile the launch check refuses: a consultation model (joshuafolkken/kit#5616).
const FABLE = { name: 'fable', model: 'claude-fable-5-2', effort: 'high', when: 'Design' }

function lane(): LaneInfo {
	return {
		issue: ISSUE,
		branch: `${ISSUE}-lane`,
		directory: LANE_DIRECTORY,
		seat: 1,
		development_port: undefined,
		preview_port: undefined,
		output: undefined,
		is_stranded: false,
	}
}

function write_setting(directory: string, profile: typeof SONNET): void {
	const worker = { default: profile.name, profiles: [profile] }

	mkdirSync(directory, { recursive: true })
	writeFileSync(
		path.join(directory, PACKAGE_JSON),
		JSON.stringify({ name: 'app', josh: { worker } }),
		'utf8',
	)
}

beforeEach(() => {
	vi.spyOn(agent_diagnostics, 'check').mockReturnValue({ kind: 'ready' })
	vi.spyOn(lane_transition_guards, 'blocked').mockResolvedValue(undefined)
	vi.spyOn(git_gh_issue_write, 'read_label_names').mockResolvedValue([])
	// The lane is a linked work tree of the primary checkout, whose `.git` is the common directory.
	vi.spyOn(git_command, 'git_directories').mockResolvedValue([
		path.join(PRIMARY_DIRECTORY, '.git', 'worktrees', ISSUE),
		path.join(PRIMARY_DIRECTORY, '.git'),
	])
})

afterEach(() => {
	vi.restoreAllMocks()
	rmSync(path.join(LANE_DIRECTORY, PACKAGE_JSON), { force: true })
	rmSync(path.join(PRIMARY_DIRECTORY, PACKAGE_JSON), { force: true })
})

describe('lane_dispatch_prepare.prepared — where josh.worker is read', () => {
	it('launches on the primary checkout’s setting past a lane setting the check refuses', async () => {
		write_setting(PRIMARY_DIRECTORY, SONNET)
		write_setting(LANE_DIRECTORY, FABLE)

		expect(await lane_dispatch_prepare.prepared(lane(), true)).toMatchObject({
			kind: 'prepared',
			profile: { model: SONNET.model },
		})
	})

	it('reads the lane’s own checkout outside a linked work tree', async () => {
		vi.spyOn(git_command, 'git_directories').mockResolvedValue([])
		write_setting(LANE_DIRECTORY, FABLE)

		expect(await lane_dispatch_prepare.prepared(lane(), true)).toMatchObject({ kind: 'rejected' })
	})
})
