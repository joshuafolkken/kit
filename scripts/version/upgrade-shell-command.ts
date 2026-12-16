import path from 'node:path'
import { PACKAGE_DIR } from '#scripts/init/init-paths'
import { shell_quote } from '#scripts/lib/shell-quote'
import { npm_acquisition } from '#scripts/registry-migration/npm-acquisition'
import { KIT_PACKAGE_NAME } from './kit-descriptor'
import { npm_registry } from './npm-registry'
import type { PackageVersionConfig } from './version-command-config'

// One upgrade the version commands offer and run: `text` is the line printed after `Run:`, and
// `steps` are the argument vectors executed in order, each only after the one before it succeeded.
// A command kit builds itself is spawned without a shell, so a registry-supplied version is never
// parsed by one; only the consumer's own configured command goes through `sh -c`.
interface UpgradeCommand {
	text: string
	steps: ReadonlyArray<ReadonlyArray<string>>
}

// Where the project-scope install runs, and whether that project also declares the package under
// `peerDependencies` — an add-on that requires its toolkit of the consumers it is installed into.
interface UpgradeTarget {
	root?: string
	is_peer?: boolean
}

const STEP_SEPARATOR = ' && '
// The dist-tag `josh adopt` names when it pulls whatever is newest inward.
const LATEST_DIST_TAG = 'latest'
// The steps after the install name josh commands, not paths: resolved when each runs, they find kit
// in the tree the install left, while a path resolved before it — the running kit's own tsx or
// script — may have been pruned from the store by that same install.
const JOSH_ARGV = ['pnpm', 'josh']
const GH_PACKAGES_COMMAND = 'version:gh-packages'
const PEER_FLOOR_COMMAND = 'version:peer-floor'

function update_scope_flag(is_local: boolean): string {
	return is_local ? '-D' : '-g'
}

// An add-on keeps its toolkit under `peerDependencies` at an open `>=` floor; after the install,
// `version:peer-floor` (`peer-floor-raise.ts`) raises it to the version the install actually left (see that script).
function peer_steps(is_peer: boolean, package_name: string): Array<Array<string>> {
	if (!is_peer) return []

	return [[...JOSH_ARGV, PEER_FLOOR_COMMAND, package_name]]
}

function update_argv(
	latest: string,
	is_local: boolean,
	config: PackageVersionConfig,
): Array<string> {
	const registry =
		!is_local && config.package_name === KIT_PACKAGE_NAME
			? ['--config.@joshuafolkken:registry=https://registry.npmjs.org/']
			: []

	return [
		'pnpm',
		'add',
		update_scope_flag(is_local),
		...registry,
		`${config.package_name}@${latest}`,
	]
}

// The bare `pnpm add` invocation that installs one package at an exact version, in the global or the
// project (dev-dependency) scope.
function format_update_command(
	latest: string,
	is_local: boolean,
	config: PackageVersionConfig,
): string {
	return update_argv(latest, is_local, config).join(' ')
}

function needs_migration(is_local: boolean, package_name: string, root: string): boolean {
	if (!is_local || package_name !== KIT_PACKAGE_NAME) return false

	return !npm_acquisition.is_installed_from_npm(root)
}

// The migration entry verifies one exact release, so the `latest` tag is read from public npm here,
// and the install that follows takes the same version the entry verified. Left as the tag only when
// the registry cannot answer; the entry then refuses it in its own words.
function migration_version(version: string): string {
	if (version !== LATEST_DIST_TAG) return version

	return npm_registry.read_latest(KIT_PACKAGE_NAME) ?? version
}

// The upgrade for one target. A kit project before migration first verifies the whole scope through
// the transactional entry. A project-scope install is followed by kit's lockfile repair
// (`version:gh-packages`), which a global install does not need. The printed text is derived from the
// steps, so the hint and what actually runs cannot drift apart.
function upgrade_steps(
	latest: string,
	is_local: boolean,
	config: PackageVersionConfig,
	target: Required<UpgradeTarget>,
): Array<Array<string>> {
	const is_migrating = needs_migration(is_local, config.package_name, target.root)
	const version = is_migrating ? migration_version(latest) : latest
	const steps = [
		update_argv(version, is_local, config),
		...peer_steps(target.is_peer, config.package_name),
	]

	if (is_migrating) {
		steps.unshift(['node', path.join(PACKAGE_DIR, 'dist/registry-migrate.mjs'), version])
	}

	if (is_local) steps.push([...JOSH_ARGV, GH_PACKAGES_COMMAND])

	return steps
}

function build_upgrade_command(
	latest: string,
	is_local: boolean,
	config: PackageVersionConfig,
	target: UpgradeTarget = {},
): UpgradeCommand {
	const steps = upgrade_steps(latest, is_local, config, {
		root: target.root ?? process.cwd(),
		is_peer: target.is_peer ?? false,
	})

	return {
		text: steps
			.map((step) => step.map((argument) => shell_quote.word(argument)).join(' '))
			.join(STEP_SEPARATOR),
		steps,
	}
}

// The consumer's own configured command — `pnpm add -g …`, or a chain with `&&` — is inside the trust
// boundary and needs a shell to mean what it says.
function shell_upgrade_command(command: string): UpgradeCommand {
	return { text: command, steps: [['sh', '-c', command]] }
}

function build_upgrade_shell_command(
	latest: string,
	is_local: boolean,
	config: PackageVersionConfig,
): string {
	return build_upgrade_command(latest, is_local, config).text
}

export type { UpgradeCommand, UpgradeTarget }
export {
	LATEST_DIST_TAG,
	build_upgrade_command,
	build_upgrade_shell_command,
	format_update_command,
	shell_upgrade_command,
}
