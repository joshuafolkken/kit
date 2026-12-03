// A cached sound's name and age, the same on a terminal and in a browser (`run-board-sound-wav.ts`, its
// two stores): `<name>-<digest>.wav` — `.f64` for a theme's primed samples (`run-board-sound-prime.ts`)
// — the digest of what tells the sound apart and of the sources that render it; and the age past which
// a sound no board has used is pruned. The digest is a plain 48-bit hash a browser computes as
// synchronously as a terminal: a name only has to tell sounds apart, not resist an attacker.

/* eslint-disable no-bitwise -- a 32-bit integer hash is defined over integer operations */

// Each of the two hashes gives six of the digest's twelve hex characters, from its eight.
const HALF_CHARS = 6
const WORD_CHARS = 8
const HEX = 16
const SEED_A = 0x9e_37_79_b9
const SEED_B = 0x85_eb_ca_6b
const PRIME = 0x01_00_01_93
const MIX = 0x2c_1b_3c_6d
const SHIFT = 15
// A cache file's name: a sound's name, a dash, its twelve hex characters of digest and `.wav` or `.f64`.
const CACHE_FILE = /^[\w-]+-[\da-f]{12}\.(?:wav|f64)$/u
const MS_PER_DAY = 86_400_000
const MAX_AGE_DAYS = 30
// How long a board trusts a sound it played to be still there, unasked, and so how often a running
// board touches each sound it plays (`run-board-sound-store.ts` → `is_kept`): a file touched within it
// is in use, which the size cap never deletes (`run-board-sound-prune.ts`).
const IN_USE_MS = MS_PER_DAY

// `text`'s 32-bit FNV-1a hash from `seed`, its bits mixed at the end.
function hash32(text: string, seed: number): number {
	let value = seed

	for (let index = 0; index < text.length; index += 1) {
		value = Math.imul(value ^ (text.codePointAt(index) ?? 0), PRIME)
	}

	return Math.imul(value ^ (value >>> SHIFT), MIX) >>> 0
}

function hex(value: number): string {
	return value.toString(HEX).padStart(WORD_CHARS, '0').slice(-HALF_CHARS)
}

// `text`'s digest: two independent hashes, 24 bits of each.
function digest(text: string): string {
	return `${hex(hash32(text, SEED_A))}${hex(hash32(text, SEED_B))}`
}

// A sound's file name: `name`, then the digest of `definition` with the sources' own digest, then
// `extension`.
function file_name_of(
	name: string,
	definition: unknown,
	sources_digest: string,
	extension = 'wav',
): string {
	return `${name}-${digest(JSON.stringify([definition, sources_digest]))}.${extension}`
}

// Whether `file` has the shape `file_name_of` gives: the only entries a prune may delete.
function is_cache_file(file: string): boolean {
	return CACHE_FILE.test(file)
}

// Whether a sound last used at `used_ms` has gone unused for `MAX_AGE_DAYS` by `now_ms`.
function is_stale(used_ms: number, now_ms: number): boolean {
	return used_ms < now_ms - MAX_AGE_DAYS * MS_PER_DAY
}

const run_board_sound_name = {
	IN_USE_MS,
	MAX_AGE_DAYS,
	digest,
	file_name_of,
	is_cache_file,
	is_stale,
}

export { run_board_sound_name }
