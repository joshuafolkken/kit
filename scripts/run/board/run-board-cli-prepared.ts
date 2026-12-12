import type { ExitGuard } from './run-board-exit-record'
import type { BoardLook } from './run-board-look'
import type { BoardPorts } from './run-board-state'
import { run_board_sound_prepare_thread } from './sound/run-board-sound-prepare-thread'
import { run_board_sound_prune } from './sound/run-board-sound-prune'

// The sound cache's work a live `run:board` starts on the process's own ports (`run-board-cli.ts` →
// `watch`): its pruning, and which live boards get a sound preparer.

// A terminal's live board on the process's own ports prepares the sounds of the theme it shows off its
// thread, as it asks (`run-board-sound-prepare-thread.ts`); a served board's sounds render in the
// browser, in its page's worker (`run-board-web-sound-prepare.ts`), a board launched with
// `--sound off` plays none, and a test's board is offered none here — its every ask fails, silent,
// unless the test offers one (`run-board-sound-preparer-fixture.ts`).
function prepared(exits: ExitGuard | undefined, live: BoardPorts, look: BoardLook): BoardPorts {
	if (exits === undefined || look.surface !== undefined || live.typing_sound === undefined) {
		return live
	}

	return run_board_sound_prepare_thread.prepared_ports(live)
}

// The live board's ports `drawn` gives, its sound cache seen to: pruned of files long unused, off the
// draw path, before the ports are drawn — a test's board leaves it be — then a preparer offered.
function started(
	exits: ExitGuard | undefined,
	drawn: () => BoardPorts,
	look: BoardLook,
): BoardPorts {
	if (exits !== undefined) run_board_sound_prune.start()

	return prepared(exits, drawn(), look)
}

const run_board_cli_prepared = { prepared, started }

export { run_board_cli_prepared }
