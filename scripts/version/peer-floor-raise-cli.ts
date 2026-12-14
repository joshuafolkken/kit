import { cli_entry } from '#scripts/lib/cli-entry'
import { peer_floor_raise } from './peer-floor-raise'

// The entry the upgrade's shell command runs by path after the install (`upgrade-shell-command.ts`);
// `theme:launch` imports `peer-floor-raise.ts` itself, so the main guard lives here.

function main(argv: ReadonlyArray<string>): void {
	const [package_name] = argv

	if (package_name === undefined) throw new Error('Usage: peer-floor-raise-cli <package>')
	const version = peer_floor_raise.raise(process.cwd(), package_name)

	console.info(`peer floor: ${package_name} ${peer_floor_raise.PEER_FLOOR_PREFIX}${version}`)
}

if (cli_entry.is_main(import.meta.url)) main(cli_entry.command_arguments())

const peer_floor_raise_cli = { main }

export { peer_floor_raise_cli }
