// cspell:words xoxb

import { crc32 } from 'node:zlib'

// One sample of every shape `token-shape.ts` knows, by the shape's name. Each is assembled at run
// time, so no source file holds a literal credential for the secretlint scan to flag.

interface TokenSample {
	name: string
	sample: string
}

// A classic GitHub token ends in the CRC32 of the characters before it, in base 62; secretlint 15
// reports no token whose checksum is wrong.
const GITHUB_ENTROPY_LENGTH = 30
const CHECKSUM_LENGTH = 6
const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const GITHUB_PAT_LENGTH = 82
const ANTHROPIC_KEY_BODY_LENGTH = 93
const OAUTH_BODY_LENGTH = 80
// Short enough that `ghs_` plus the App ID and first part stays under the classic shape's 36.
const JWT_PART_LENGTH = 20
const JWT_PARTS = 3
// secretlint 15 reports no value that is mostly one repeated character or a run such as `1234567890`,
// so every body cycles through characters that are neither.
const BODY_CYCLE = 'Q7z'
const SLACK_ID = '1928374650'
const SLACK_SECRET_LENGTH = 24

function body_of(length: number): string {
	return BODY_CYCLE.repeat(length).slice(0, length)
}

function checksum_of(entropy: string): string {
	let rest = crc32(entropy)
	let checksum = ''

	while (checksum.length < CHECKSUM_LENGTH) {
		checksum = BASE62.charAt(rest % BASE62.length) + checksum
		rest = Math.floor(rest / BASE62.length)
	}

	return checksum
}

function github_token_of(): string {
	const entropy = body_of(GITHUB_ENTROPY_LENGTH)

	return `ghp_${entropy}${checksum_of(entropy)}`
}

function jwt_of(): string {
	return Array.from({ length: JWT_PARTS }, () => body_of(JWT_PART_LENGTH)).join('.')
}

const TOKEN_SAMPLES: ReadonlyArray<TokenSample> = [
	{ name: 'GitHub token', sample: github_token_of() },
	{ name: 'GitHub App installation token', sample: `ghs_12345678_${jwt_of()}` },
	{ name: 'GitHub fine-grained token', sample: `github_pat_${body_of(GITHUB_PAT_LENGTH)}` },
	{
		name: 'Slack token',
		sample: ['xoxb', SLACK_ID, SLACK_ID, body_of(SLACK_SECRET_LENGTH)].join('-'),
	},
	{ name: 'Anthropic API key', sample: `sk-ant-api03-${body_of(ANTHROPIC_KEY_BODY_LENGTH)}AA` },
	{ name: 'Anthropic OAuth token', sample: `sk-ant-oat01-${body_of(OAUTH_BODY_LENGTH)}` },
]

function sample_of(name: string): string {
	const found = TOKEN_SAMPLES.find((entry) => entry.name === name)
	if (found === undefined) throw new Error(`No sample for the ${name} shape.`)

	return found.sample
}

const token_shape_fixture = { TOKEN_SAMPLES, sample_of }

export { token_shape_fixture }
