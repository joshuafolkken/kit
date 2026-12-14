import { propagate_targets } from '#scripts/propagate/propagate-targets'
import { execaSync } from 'execa'

// Run right after `josh adopt` / `josh propagate` installs a toolkit into an add-on that declares it
// under `peerDependencies`: raises that peer floor to the version pnpm actually installed — not the
// one the registry calls latest, which `minimumReleaseAge` or a GitHub-routed scope can resolve
// differently. Written by `pnpm pkg set` rather than `pnpm add --save-peer`, which saves
// `^<resolved>` whatever range it is given: a cap that pins a 0.x toolkit to one minor. The open `>=`
// floor is the add-on convention (`docs/board-theme-authoring.md`).

const PEER_FLOOR_PREFIX = '>='

function floor_argv(package_name: string, version: string): Array<string> {
	return ['pkg', 'set', `peerDependencies["${package_name}"]=${PEER_FLOOR_PREFIX}${version}`]
}

// Refuses when the install left no readable version, rather than writing a floor it cannot name.
function raise(root: string, package_name: string): string {
	const version = propagate_targets.installed_version(root, package_name)

	if (version === undefined) {
		throw new Error(`peer floor: ${package_name} is not installed in ${root}`)
	}

	execaSync('pnpm', floor_argv(package_name, version), { cwd: root, stdio: 'inherit' })

	return version
}

const peer_floor_raise = { PEER_FLOOR_PREFIX, floor_argv, raise }

export { peer_floor_raise }
