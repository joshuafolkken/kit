import { project_checks } from '#scripts/gate/project-checks'

// In kit itself, `josh latest` regenerates `THIRD-PARTY-NOTICES` from the packages the update just
// installed, so the refreshed file lands in the same change as the lockfile. `josh notices` is
// kit-only (its generator lives under the undistributed `tools/`), so a consumer never reaches it:
// the update there runs as it always has, with no call and no output.

type Runner = (arguments_: Array<string>) => number

const NOTICES_COMMAND = ['pnpm', 'josh', 'notices']

// Non-zero when the regeneration failed, after saying how to finish it by hand.
function refresh(run: Runner, directory: string = process.cwd()): number {
	if (!project_checks.is_kit_repository(directory)) return 0
	const status = run([...NOTICES_COMMAND])

	if (status !== 0) {
		console.error(
			'\n✖ THIRD-PARTY-NOTICES was not regenerated — run `pnpm josh notices` and commit it with the update',
		)
	}

	return status
}

const latest_notices = { NOTICES_COMMAND, refresh }

export { latest_notices }
