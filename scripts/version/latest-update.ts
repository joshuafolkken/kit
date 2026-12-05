#!/usr/bin/env tsx
/**
 * Filtered `pnpm update --latest` that skips overridden packages and never downgrades.
 *
 * Usage: tsx scripts/version/latest-update.ts
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PACKAGE_JSON } from '#scripts/lib/package-manifest'
import { file_reader } from '#scripts/lib/read-file'
import { lockfile_overrides } from '#scripts/overrides/lockfile-overrides'
import { overrides_files } from '#scripts/overrides/overrides-files'
import { overrides_check } from '#scripts/overrides/overrides-logic'
import { execaSync } from 'execa'
import { fresh_metadata_cache } from './fresh-metadata-cache'
import { latest_notices } from './latest-notices'
import { latest_prerelease } from './latest-prerelease'
import { latest_regression, type VersionRegression } from './latest-regression'
import { playwright_browsers } from './playwright-browsers'
import { safe_chain_version_update } from './safe-chain-version-update'

const LOCKFILE_PATH = 'pnpm-lock.yaml'

interface TreeSnapshot {
	package_json: string
	lockfile: string
}

function run(arguments_: Array<string>): number {
	const [cmd, ...rest] = arguments_
	if (cmd === undefined) return 0
	console.info(`\n▶ ${arguments_.join(' ')}`)
	const result = execaSync(cmd, rest, { stdio: 'inherit', reject: false })

	return result.exitCode ?? 1
}

function run_update_stages(stages: Array<Array<string>>): number {
	for (const stage of stages) {
		const status = run(stage)
		if (status !== 0) return status
	}

	return 0
}

function take_snapshot(): TreeSnapshot {
	return {
		package_json: readFileSync(PACKAGE_JSON, 'utf8'),
		lockfile: file_reader.read_file_or_empty(LOCKFILE_PATH),
	}
}

// Restoring the files verbatim is the only recovery available: while the newer version is
// suppressed it is also unresolvable, so putting the old range back and re-installing fails with
// "the latest release is <older>". The captured lockfile still carries the resolved URL and
// integrity, which installs fine.
function restore_snapshot(snapshot: TreeSnapshot): void {
	writeFileSync(PACKAGE_JSON, snapshot.package_json)
	if (snapshot.lockfile.length > 0) writeFileSync(LOCKFILE_PATH, snapshot.lockfile)
}

function report_kept_back(regressions: ReadonlyArray<VersionRegression>): void {
	console.info(latest_regression.format_kept_back_notice(regressions))
}

// The direct-dependency `--latest` bump lifts the package.json ranges; this second, argument-less
// pass then re-resolves every tier the lockfile carries within those ranges, which is the only stage
// that reaches the indirect packages a direct-only update leaves pinned at a stale resolution.
// `pnpm update` defaults to depth Infinity, so no flag is needed to reach
// the whole tree. The re-resolution stage always runs — even when every direct dependency is
// overridden and the `--latest` stage is absent, the indirect tiers still need re-resolving.
const PNPM_UPDATE_ALL_TIERS = ['pnpm', 'update']

function build_update_commands(): Array<Array<string>> {
	const content = readFileSync(PACKAGE_JSON, 'utf8')
	const latest = overrides_check.build_update_command(
		overrides_files.read_current_overrides(),
		content,
	)
	const stages: Array<Array<string>> = latest === undefined ? [] : [latest]

	return [...stages, [...PNPM_UPDATE_ALL_TIERS]]
}

interface UpdateOutcome {
	status: number
	is_rolled_back: boolean
}

function find_regressions_after_update(snapshot: TreeSnapshot): Array<VersionRegression> {
	const after = readFileSync(PACKAGE_JSON, 'utf8')

	return latest_regression.find_regressions(snapshot.package_json, after)
}

// The installed stable version is still allowed, so the put-back range resolves and only those
// entries are re-installed; the rest of the update stays (`latest-prerelease.ts`).
function keep_stable_ranges(snapshot: TreeSnapshot): number {
	const after = readFileSync(PACKAGE_JSON, 'utf8')
	const kept = latest_prerelease.find_new_prereleases(snapshot.package_json, after)
	if (kept.length === 0) return 0

	writeFileSync(PACKAGE_JSON, latest_prerelease.with_stable_ranges(after, kept))
	console.info(latest_prerelease.format_stable_kept_notice(kept))

	return fresh_metadata_cache.run_in_fresh_cache([['pnpm', 'install']], run_update_stages)
}

// Rolling the whole update back rather than retrying without the offender: excluding a package from
// the update targets does not exclude it from resolution, and while its installed version sits above
// the newest allowed one that version is unresolvable, so a retry can only fail with
// ERR_PNPM_NO_MATCHING_VERSION. The choice is genuinely between a downgrade and no update, and this
// takes no update — the condition is transient, so a later run picks the upgrades up.
//
// Exits zero: the tree is left exactly as it was found, nothing is broken, and every workflow that
// runs `josh latest` in its preamble would otherwise stop for a situation that resolves itself.
function update_without_downgrading(snapshot: TreeSnapshot): UpdateOutcome {
	const status = fresh_metadata_cache.run_in_fresh_cache(build_update_commands(), run_update_stages)
	if (status !== 0) return { status, is_rolled_back: false }

	const regressions = find_regressions_after_update(snapshot)

	if (regressions.length === 0) {
		return { status: keep_stable_ranges(snapshot), is_rolled_back: false }
	}

	restore_snapshot(snapshot)
	report_kept_back(regressions)

	return { status: 0, is_rolled_back: true }
}

function report_excluded(excluded: ReadonlyArray<string>): void {
	if (excluded.length === 0) return

	console.info(`\n⏭ Skipping held-back / overridden packages: ${excluded.join(', ')}`)
}

// Printed unconditionally so the overrides verdict does not depend on an agent remembering which
// file to open afterwards (kit #740). The summary names the files that were read, so a run with no
// overrides anywhere is distinguishable from a run that looked in the wrong place.
function report_overrides(before: Record<string, string>): void {
	const summary = overrides_check.describe_sources(overrides_files.read_current_sources())
	const diff = overrides_check.compare(before, overrides_files.read_current_overrides())

	if (!diff.is_changed) {
		console.info(`\n✔ overrides unchanged (${summary}).`)

		return
	}

	console.warn(`\n⚠ overrides changed (${summary}) — restore them unless the change was intended:`)

	for (const line of overrides_check.format_diff_lines(diff)) {
		console.warn(line)
	}
}

// The overrides verdict above only says the overrides file is intact; it says nothing about whether
// the lockfile still honours it. Verifying that here is what turns a push-time CI failure into a
// local one: `trustLockfile: true` (distributed in pnpm-workspace.yaml) makes
// `pnpm install --frozen-lockfile` pass locally on the very lockfile CI refuses to install, so no
// existing local gate covers the case (kit #744). Exits non-zero — the tree as it stands cannot be
// installed by CI, so continuing the chain would only build on a broken lockfile.
//
// Reads the overrides back off disk rather than reusing the pre-update snapshot: CI resolves against
// the files as committed, so a run that also moved an override must be judged against the new value.
function report_lockfile_overrides(): void {
	const lockfile = file_reader.read_file_or_empty(LOCKFILE_PATH)
	const overrides = overrides_files.read_current_overrides()
	const mismatches = lockfile_overrides.find_specifier_mismatches(lockfile, overrides)

	if (mismatches.length === 0) return

	console.error(`\n✖ ${LOCKFILE_PATH} no longer honours the overrides — CI cannot install it:`)

	for (const line of lockfile_overrides.format_mismatch_lines(mismatches)) {
		console.error(line)
	}

	console.error(`\n  Restore it with: git checkout HEAD -- ${LOCKFILE_PATH} && pnpm install`)
	process.exitCode = 1
}

// The browsers follow what `node_modules` holds, not how the update ended: a later stage failing
// after `@playwright/test` moved, and a rollback — which restores the manifest and the lockfile but
// leaves the newer package installed — both leave a Playwright whose browsers were never downloaded,
// and the browser tests that run next would fail with "Executable doesn't exist".
function install_browsers(playwright_version: string | undefined): void {
	if (playwright_browsers.install_when_needed(playwright_version) !== 0) process.exitCode = 1
}

// What follows the versions the update settled on: the workflows' safe-chain pin and, in kit itself,
// `THIRD-PARTY-NOTICES`. A failed regeneration fails the command as a failed browser install does —
// the update stays, and the exit code stops the chain before it is recorded as done.
function sync_settled_versions(): void {
	safe_chain_version_update.sync()
	if (latest_notices.refresh(run) !== 0) process.exitCode = 1
}

// The sync acts on the versions the update settled on, so it runs neither after a failed update nor
// after a rollback — the latter so the files really are left exactly as they were found: it rewrites
// the workflows' pinned safe-chain installer, which would contradict the notice that nothing changed.
function main(): void {
	const snapshot = take_snapshot()
	const playwright_version = playwright_browsers.read_installed_version()
	const overrides = overrides_files.read_current_overrides()

	report_excluded(overrides_check.list_excluded_package_names(overrides))

	const outcome = update_without_downgrading(snapshot)

	// A failed `pnpm update` fails the command: the `josh latest` chain and `josh adopt` both read the
	// exit code, and a zero here would let them carry on over dependencies that were never updated.
	if (outcome.status !== 0) process.exitCode = outcome.status

	report_overrides(overrides)
	report_lockfile_overrides()

	if (outcome.status === 0 && !outcome.is_rolled_back) sync_settled_versions()

	install_browsers(playwright_version)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()

const latest_update = {
	run,
	main,
	build_update_commands,
	run_update_stages,
	take_snapshot,
	restore_snapshot,
}

export { latest_update }
