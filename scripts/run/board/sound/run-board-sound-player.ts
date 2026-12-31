import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process'
import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'
import { run_board_output_hold } from '#scripts/run/board/run-board-output-hold'
import { run_board_sound_cue_file } from './run-board-sound-cue-file'
import type { CueName } from './run-board-sound-cues'
import {
	run_board_sound_resident,
	type Resident,
	type ResidentPorts,
} from './run-board-sound-resident'
import { run_board_sound_stream } from './run-board-sound-stream'
import { run_board_sound_wav } from './run-board-sound-wav'

const { BEL } = run_board_control_characters

// **A WAV file plays through the OS's own player, with the terminal bell as the fallback** (#7945).
// The player runs as a detached child that is never awaited, so a board render never stalls on it.
// Each platform lists its candidates in order; a candidate that is missing or fails to start emits
// `error` (ENOENT included) and the next one is tried, so "absent" and "broken" share one path and no
// PATH scan is needed. A platform with no row, or with every candidate failed, rings BEL instead.
// `windowsHide` keeps the detached PowerShell from opening a console window over the board.
const SPAWN_OPTIONS: SpawnOptions = { detached: true, stdio: 'ignore', windowsHide: true }
// A native loop never ends by itself, so it waits on a stdin the board holds open and ends at its EOF:
// the OS closes the board's end however the board dies, SIGKILL and crashes included (joshuafolkken/kit#8747).
const PIPED_SPAWN_OPTIONS: SpawnOptions = { ...SPAWN_OPTIONS, stdio: ['pipe', 'ignore', 'ignore'] }
const POWERSHELL_OPTIONS = ['-NoProfile', '-Command']
const RAW_CHANNELS = '--channels=1'

interface Player {
	command: string
	args: (file: string) => Array<string>
	options?: SpawnOptions
}

// A started player: `exit` and `kill` let a sound that plays while something lasts be ended
// (joshuafolkken/kit#8250).
interface Playing {
	stdin?: ChildProcess['stdin']
	on: (event: 'error' | 'exit', listener: (code?: ChildProcess['exitCode']) => void) => unknown
	unref: () => unknown
	kill: () => unknown
}

type SoundSpawner = (command: string, args: Array<string>, options: SpawnOptions) => Playing

interface SoundPorts {
	spawner: SoundSpawner
	write: (text: string) => unknown
}

// What a start is told: each candidate as it starts — the one that ends up playing last — and that
// every candidate failed.
interface StartHandlers {
	started: (child: Playing) => void
	failed: () => void
}

// The platform whose players are tried and the ports they spawn and write through; this process's own when omitted.
interface PlayerOptions {
	platform?: NodeJS.Platform
	ports?: SoundPorts
}

function powershell_literal(file: string): string {
	return `'${file.replaceAll("'", "''")}'`
}

function powershell_args(file: string): Array<string> {
	return [
		...POWERSHELL_OPTIONS,
		`(New-Object System.Media.SoundPlayer ${powershell_literal(file)}).PlaySync()`,
	]
}

function file_only(file: string): Array<string> {
	return [file]
}

const PLAYERS: Partial<Record<NodeJS.Platform, Array<Player>>> = {
	darwin: [{ command: 'afplay', args: file_only }],
	win32: [{ command: 'powershell', args: powershell_args }],
	linux: [
		{ command: 'paplay', args: file_only },
		{ command: 'pw-play', args: file_only },
		{ command: 'aplay', args: file_only },
	],
}

const DEFAULT_PORTS: SoundPorts = {
	spawner: spawn,
	// The bell is the board's own write, so it is not one the run:board output hold keeps (#9008).
	write: (text) => run_board_output_hold.terminal.write(text),
}

function players_for(platform: NodeJS.Platform): Array<Player> {
	return PLAYERS[platform] ?? []
}

// A spawn that throws as it starts (EMFILE, EAGAIN) is a candidate that failed, as one emitting `error`
// is, so it never ends the board drawing it (joshuafolkken/kit#8381).
function spawned(player: Player, file: string, ports: SoundPorts): Playing | undefined {
	try {
		return ports.spawner(player.command, player.args(file), player.options ?? SPAWN_OPTIONS)
	} catch {
		return undefined
	}
}

// Every player this process started that has not exited, so the board can end them all as it leaves:
// a detached player outlives the board otherwise (joshuafolkken/kit#8917).
const PLAYING = new Set<Playing>()

// A started candidate: one that fails to start goes on to `next`.
function begin(child: Playing, next: () => void, handlers: StartHandlers): void {
	PLAYING.add(child)
	child.on('exit', () => PLAYING.delete(child))
	child.on('error', next)
	handlers.started(child)
	child.unref()
}

// Every player still playing ended: one-shots, cues and loops alike.
function stop_all(): void {
	for (const child of PLAYING) child.kill()
	PLAYING.clear()
}

// The resident player a themed board keeps open on a Mac (joshuafolkken/kit#9087); none until prepared.
const RESIDENT: { current: Resident | undefined } = { current: undefined }

// The resident player opened, on a Mac only and once; every sound after plays through it first.
function prepare({
	platform = process.platform,
	ports,
}: { platform?: NodeJS.Platform; ports?: ResidentPorts } = {}): void {
	if (platform !== 'darwin' || RESIDENT.current !== undefined) return
	RESIDENT.current = run_board_sound_resident.open(ports)
}

// The resident player closed and forgotten, its sounds ended; sounds spawn their own players again.
function close(): void {
	if (RESIDENT.current !== undefined) run_board_sound_resident.close(RESIDENT.current)
	RESIDENT.current = undefined
}

// The wait for the resident player's output to open: none with no resident, once open, or once gone.
function opening(): Promise<void> | undefined {
	return RESIDENT.current?.opening
}

// `file` started on the resident player; false where there is none or it cannot play it.
function resident_started(file: string, is_loop: boolean, handlers: StartHandlers): boolean {
	const child = RESIDENT.current && run_board_sound_resident.play(RESIDENT.current, file, is_loop)

	if (child === undefined) return false
	begin(child, handlers.failed, handlers)

	return true
}

function start_first(
	file: string,
	players: Array<Player>,
	launch: { ports: SoundPorts; handlers: StartHandlers },
): void {
	const [player, ...rest] = players

	if (player === undefined) {
		launch.handlers.failed()

		return
	}

	function next(): void {
		start_first(file, rest, launch)
	}

	const child = spawned(player, file, launch.ports)

	if (child === undefined) next()
	else begin(child, next, launch.handlers)
}

// The file started on the platform's first working candidate, each start and the failure of every
// candidate told to `handlers`; nothing is written, so a caller chooses its own fallback.
function start(
	file: string,
	handlers: StartHandlers,
	{ platform = process.platform, ports = DEFAULT_PORTS }: PlayerOptions = {},
): void {
	if (!resident_started(file, false, handlers)) {
		start_first(file, players_for(platform), { ports, handlers })
	}
}

function mac_loop_args(file: string): Array<string> {
	const script = [
		'ObjC.import("AVFoundation");',
		'function run(argv) {',
		'const player = $.AVAudioPlayer.alloc.initWithContentsOfURLError($.NSURL.fileURLWithPath(argv[0]), null);',
		'player.numberOfLoops = -1;',
		'if (!player.play) throw new Error("Audio playback failed");',
		'$.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;',
		'player.stop;',
		'}',
	].join('\n')

	return ['-l', 'JavaScript', '-e', script, file]
}

function windows_loop_args(file: string): Array<string> {
	return [
		...POWERSHELL_OPTIONS,
		`$player = New-Object System.Media.SoundPlayer ${powershell_literal(file)}; $player.Load(); $player.PlayLooping(); [Console]::In.ReadToEnd() | Out-Null; $player.Stop()`,
	]
}

// A raw-PCM player is told the file's own rate, since the WAV header it would read is stripped
// (joshuafolkken/kit#8365: the matrix click is 48 kHz, the cues 44.1 kHz).
function raw_rate(file: string): string {
	return String(run_board_sound_wav.rate_of(file))
}

const LOOP_PLAYERS: Partial<Record<NodeJS.Platform, Array<Player>>> = {
	darwin: [{ command: 'osascript', args: mac_loop_args, options: PIPED_SPAWN_OPTIONS }],
	win32: [{ command: 'powershell', args: windows_loop_args, options: PIPED_SPAWN_OPTIONS }],
	linux: [
		{
			command: 'paplay',
			args: (file) => ['--raw', '--format=s16le', `--rate=${raw_rate(file)}`, RAW_CHANNELS],
		},
		{
			command: 'pw-play',
			args: (file) => ['--raw', '--format=s16', `--rate=${raw_rate(file)}`, RAW_CHANNELS, '-'],
		},
		{
			command: 'aplay',
			args: (file) => ['-t', 'raw', '-f', 'S16_LE', '-r', raw_rate(file), '-c', '1'],
		},
	],
}

function loop_players(platform: NodeJS.Platform): Array<Player> {
	return LOOP_PLAYERS[platform] ?? []
}

// A Linux loop streams the file's samples to its raw-PCM player; other platforms' players read the file.
function loop_ports(file: string, platform: NodeJS.Platform, ports: SoundPorts): SoundPorts {
	return platform === 'linux' ? run_board_sound_stream.ports_for(file, ports) : ports
}

function loop_spawned(
	file: string,
	handlers: StartHandlers,
	{ platform, ports }: Required<PlayerOptions>,
): void {
	try {
		const output = loop_ports(file, platform, ports)

		start_first(file, loop_players(platform), { ports: output, handlers })
	} catch {
		handlers.failed()
	}
}

// Loop inside one audio stream, without closing the output between WAV boundaries: on the resident
// player where one is open, else on a player of its own.
function loop(
	file: string,
	handlers: StartHandlers,
	{ platform = process.platform, ports = DEFAULT_PORTS }: PlayerOptions = {},
): void {
	if (!resident_started(file, true, handlers)) loop_spawned(file, handlers, { platform, ports })
}

function play(
	file: string,
	{ platform = process.platform, ports = DEFAULT_PORTS }: PlayerOptions = {},
): void {
	const handlers: StartHandlers = {
		started: () => {
			// a one-shot sound is let go, never ended
		},
		failed: () => ports.write(BEL),
	}

	start(file, handlers, { platform, ports })
}

// A cue's WAV as the store holds it, never made here (`run-board-sound-cue-file.ts`); none where it is
// not stored.
function cue_file(name: CueName, directory?: string): string | undefined {
	return run_board_sound_cue_file.stored(name, directory)
}

// A cue's WAV played; a cue the store does not hold rings BEL, as a missing player does.
function play_cue(
	name: CueName,
	platform: NodeJS.Platform = process.platform,
	ports: SoundPorts = DEFAULT_PORTS,
	directory?: string,
): void {
	const file = cue_file(name, directory)

	if (file === undefined) ports.write(BEL)
	else play(file, { platform, ports })
}

// A sound a coming frame may start: a path here names a WAV already on disk — the board resolves only
// what its preparer wrote (`run-board-sound-wav.ts`) — so nothing is left to read ahead; the browser's
// player reads it ahead from its store (`run-board-web-sound-player.ts`).
function warm(_file: string): void {
	// nothing to render ahead of the play
}

const run_board_sound_player = {
	BEL,
	close,
	// Exported for the unit suite's sound guard alone (`tools/test/test-sound-guard.ts`).
	DEFAULT_PORTS,
	cue_file,
	players_for,
	play,
	play_cue,
	loop,
	opening,
	prepare,
	start,
	stop_all,
	warm,
}

export type { Player, Playing, SoundPorts, SoundSpawner, StartHandlers }
export { run_board_sound_player }
