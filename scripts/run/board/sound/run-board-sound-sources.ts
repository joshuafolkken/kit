import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { import_closure } from '#scripts/lib/import-closure'
import { file_reader } from '#scripts/lib/read-file'
import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'

// The digest of every source a cached sound's rendering depends on, so a sound's file can be named
// before it is rendered (`run-board-sound-wav.ts`): a changed source names every sound anew and renders
// it again, an unchanged one finds the file already there. A sound's definition holds functions, so
// its data cannot be hashed; the text of the code that defines and renders it can.
//
// The sources are the themes' definitions (`run-board-theme-defs.ts`), the closure of every sound module
// they import — the palettes, the voices, the shapes, the synth, the WAV writer and whatever those reach
// outside the sound modules (the host's timing, a theme's acts) — and the cue player's closure. Run from
// `dist/`, `import.meta.url` still names this source file (`scripts/build/source-location.ts`) and
// `scripts/` ships beside it, so a bundled board hashes the same sources a source run does.

const HASH = 'sha256'
const SOUND_DIRECTORY = path.dirname(fileURLToPath(import.meta.url))
const BOARD_DIRECTORY = path.join(SOUND_DIRECTORY, '..')
const DEFINITIONS = path.join(BOARD_DIRECTORY, 'theme', 'run-board-theme-defs.ts')
const CUE_PLAYER = path.join(SOUND_DIRECTORY, 'run-board-sound-player.ts')
const SOUND_PREFIX = 'run-board-sound-'
const { NUL: SEPARATOR } = run_board_control_characters

// The sound modules the definitions import, and the cue player.
function seeds(): Array<string> {
	const sounds = import_closure
		.imports_of(DEFINITIONS)
		.filter((file) => path.basename(file).startsWith(SOUND_PREFIX))

	return [...sounds, CUE_PLAYER]
}

// Every source a rendering depends on, in a stable order.
function sources(): Array<string> {
	const files = new Set([DEFINITIONS, ...import_closure.closure(seeds())])

	return [...files].toSorted((left, right) => left.localeCompare(right))
}

// Each source's place and text, hashed in order; an unreadable one counts as empty.
function digest(files: ReadonlyArray<string> = sources()): string {
	const hash = createHash(HASH)

	for (const file of files) {
		hash.update(path.relative(BOARD_DIRECTORY, file)).update(SEPARATOR)
		hash.update(file_reader.read_if_readable(file) ?? '').update(SEPARATOR)
	}

	return hash.digest('hex')
}

const run_board_sound_sources = { digest, sources }

export { run_board_sound_sources }
