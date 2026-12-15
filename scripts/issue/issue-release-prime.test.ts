import { afterEach, describe, expect, it, vi } from 'vitest'
import { issue_release_gate } from './issue-release-gate'
import { issue_release_prime, type ReleasePorts } from './issue-release-prime'
import type { PullRead } from './issue-sample-gate'

// The prime reads the latest published release's tag once and compares the cited pull request's merge
// commit against it; anything it cannot read leaves the body waiting as unread.

const PR = 9715
const SHA = 'a'.repeat(40)
const TAG = 'v1.2.3'
const MERGED_AT = '2026-12-14T09:00:00Z'
const BODY = `## 背景\n\n- 実施可能リリース: #${String(PR)}\n`
const MERGED: PullRead = { merged_at: MERGED_AT, closes: undefined, merge_commit_sha: SHA }

type ReadPull = (pr: number) => Promise<PullRead>

function ports_with(contains: boolean): ReleasePorts {
	return {
		latest_tag: vi.fn<ReleasePorts['latest_tag']>().mockResolvedValue(TAG),
		contains: vi.fn<ReleasePorts['contains']>().mockResolvedValue(contains),
	}
}

function pull_of(read: PullRead): ReadPull {
	return vi.fn<ReadPull>().mockResolvedValue(read)
}

afterEach(() => {
	issue_release_gate.reset()
})

describe('issue_release_prime.prime', () => {
	it('releases a body whose merge commit the latest release contains', async () => {
		const ports = ports_with(true)

		await issue_release_prime.prime([BODY], pull_of(MERGED), ports)

		expect(ports.contains).toHaveBeenCalledWith(TAG, SHA)
		expect(issue_release_gate.wait_of(BODY)).toBeUndefined()
	})

	it('keeps a body waiting while the latest release lacks the merge', async () => {
		await issue_release_prime.prime([BODY], pull_of(MERGED), ports_with(false))

		expect(issue_release_gate.wait_of(BODY)?.kind).toBe('unreleased')
	})

	it('reads an unmerged pull request as unreleased without a compare', async () => {
		const ports = ports_with(true)

		await issue_release_prime.prime(
			[BODY],
			pull_of({ merged_at: undefined, closes: undefined }),
			ports,
		)

		expect(ports.contains).not.toHaveBeenCalled()
		expect(issue_release_gate.wait_of(BODY)?.kind).toBe('unreleased')
	})

	it('leaves a merge read without its commit unread', async () => {
		await issue_release_prime.prime(
			[BODY],
			pull_of({ merged_at: MERGED_AT, closes: undefined }),
			ports_with(true),
		)

		expect(issue_release_gate.wait_of(BODY)?.kind).toBe('unread')
	})
})

describe('issue_release_prime.prime on a failed or needless read', () => {
	it('leaves every body unread when no release reads', async () => {
		const ports: ReleasePorts = {
			latest_tag: vi.fn<ReleasePorts['latest_tag']>().mockRejectedValue(new Error('404')),
			contains: vi.fn<ReleasePorts['contains']>(),
		}

		await issue_release_prime.prime([BODY], pull_of(MERGED), ports)

		expect(issue_release_gate.wait_of(BODY)?.kind).toBe('unread')
	})

	it('leaves the body unread when the pull request read fails', async () => {
		const read = vi.fn<ReadPull>().mockRejectedValue(new Error('gh down'))

		await issue_release_prime.prime([BODY], read, ports_with(true))

		expect(issue_release_gate.wait_of(BODY)?.kind).toBe('unread')
	})

	it('reads nothing for bodies that declare no release gate, nor for one read released', async () => {
		const ports = ports_with(true)

		await issue_release_prime.prime(['## 背景\n'], pull_of(MERGED), ports)
		expect(ports.latest_tag).not.toHaveBeenCalled()

		issue_release_gate.record(PR, true)
		await issue_release_prime.prime([BODY], pull_of(MERGED), ports)
		expect(ports.latest_tag).not.toHaveBeenCalled()
	})

	it('reads the latest tag once for many conditions', async () => {
		const ports = ports_with(false)
		const other = `## 背景\n\n- 実施可能リリース: #9716\n`

		await issue_release_prime.prime([BODY, other], pull_of(MERGED), ports)

		expect(ports.latest_tag).toHaveBeenCalledTimes(1)
		expect(ports.contains).toHaveBeenCalledTimes(2)
	})
})
