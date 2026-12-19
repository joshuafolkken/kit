import { describe, expect, it } from 'vitest'
import { COMMAND_MAP, type CommandEntry } from './josh-command-map'
import { josh_read_only } from './josh-read-only'

const NOT_READ_ONLY = 'is not read-only'
const DRY_RUN = '--dry-run'
const DRY_RUN_VALUE = '--dry-run=x'

describe('josh read-only invocations', () => {
	it.each([
		[[]],
		[['--help']],
		[['-h']],
		[['help', 'ship']],
		[['--all']],
		[['ship', '--log', '5757']],
		[['cost:audit', '--period', '14']],
		[['ca']],
		[['read:set', 'fullrun']],
		[['read:set', 'fullrun', '--bytes']],
		[['exports:unused']],
		[['code:symbol', 'josh_read_only']],
	])('passes %j', (args) => {
		expect(josh_read_only.refusal(args)).toBeUndefined()
	})

	it.each([
		[['gate']],
		[['ship', 'Title #5757']],
		[['rename']],
		[['edit:files', 'plan.json']],
		[['stop:guard']],
		[['lines', 'scripts/josh/josh.ts']],
		[['no-such-command']],
		[['toString']],
	])('refuses %j and names its usage read', (args) => {
		expect(josh_read_only.refusal(args)).toContain(`pnpm josh help ${args[0] ?? ''}`)
	})

	it('names both read-only declarations an entry can make in its refusal', () => {
		expect(josh_read_only.refusal(['gate'])).toContain(
			'its entry is not declared read-only and it carries no read-only flag its entry declares',
		)
	})
})

// `tree:status` is declared read-only on its own; the writing commands registered beside it stay
// refused (joshuafolkken/kit#6554).
describe('tree status declaration', () => {
	it('passes tree:status (ac-50a9add1)', () => {
		expect(josh_read_only.refusal(['tree:status'])).toBeUndefined()
	})

	// joshuafolkken/kit#6664: the hook ledger's per-rule table only reads.
	it('passes hook:ledger (ac-e8d487a7)', () => {
		expect(josh_read_only.refusal(['hook:ledger', '--period', '7'])).toBeUndefined()
	})

	it.each([[['run:pause', '1091', '--for', '1102']], [['run:split', '1091']], [['run:stale']]])(
		'refuses the writing command %j beside it (ac-5f5c93b1)',
		(args) => {
			expect(josh_read_only.refusal(args)).toContain(NOT_READ_ONLY)
		},
	)
})

// joshuafolkken/kit#9367: the sweep lists without its flag and removes trees with it.
describe('tree sweep declaration', () => {
	const COMMAND = 'tree:sweep'

	it('passes tree:sweep', () => {
		expect(josh_read_only.refusal([COMMAND])).toBeUndefined()
	})

	it('refuses tree:sweep --apply', () => {
		expect(josh_read_only.refusal([COMMAND, '--apply'])).toBeDefined()
	})
})

// `release --dry-run` fetches, writes and publishes nothing; the release itself stays refused.
describe('release dry-run declaration', () => {
	const COMMAND = 'release'

	it('passes release --dry-run', () => {
		expect(josh_read_only.refusal([COMMAND, DRY_RUN])).toBeUndefined()
	})

	it.each([[[]], [[DRY_RUN_VALUE]]])('refuses release %j', (rest) => {
		expect(josh_read_only.refusal([COMMAND, ...rest])).toContain(NOT_READ_ONLY)
	})
})

// `adopt --dry-run` reports the plan and writes nothing; the adoption itself stays refused.
describe('adopt dry-run declaration', () => {
	const COMMAND = 'adopt'

	it('passes adopt --dry-run', () => {
		expect(josh_read_only.refusal([COMMAND, DRY_RUN])).toBeUndefined()
	})

	it.each([[[]], [[DRY_RUN_VALUE]]])('refuses adopt %j', (rest) => {
		expect(josh_read_only.refusal([COMMAND, ...rest])).toContain(NOT_READ_ONLY)
	})
})

// joshuafolkken/kit#9953: `josh <command> --help` prints the usage and runs nothing, so it passes
// without the entry declaring it; a later help flag can belong to what the command records.
describe('command usage requests', () => {
	it.each([
		[['adopt', '--help']],
		[['adopt', '-h']],
		[['propagate', '--help']],
		[['adopt', DRY_RUN]],
	])('passes %j (ac-8487ceb1, ac-ace9875e)', (args) => {
		expect(josh_read_only.refusal(args)).toBeUndefined()
	})

	it.each([[['adopt', '--yes', '--help']], [['adopt', 'help']], [['not-a-command', '--help']]])(
		'refuses %j',
		(args) => {
			expect(josh_read_only.refusal(args)).toContain(NOT_READ_ONLY)
		},
	)
})

// Every entry whose usage offers `--dry-run` declares it read-only, so a dry run is never refused
// for a missing declaration (joshuafolkken/kit#9953).
function offers_dry_run(entry: CommandEntry): boolean {
	const flags = entry.usage.flags?.flatMap((flag) => flag.names) ?? []
	const examples = entry.usage.examples.map((example) => example.arguments)

	return [...flags, ...examples].some((text) => text.split(' ').includes(DRY_RUN))
}

describe('dry-run declarations', () => {
	it('declares --dry-run read-only on every entry whose usage offers it (ac-50a6bb9a)', () => {
		const undeclared = Object.entries(COMMAND_MAP)
			.filter(([, entry]) => offers_dry_run(entry) && entry.is_read_only !== true)
			.filter(([, entry]) => !(entry.read_only_flags ?? []).includes(DRY_RUN))
			.map(([name]) => name)

		expect(undeclared).toStrictEqual([])
	})
})

describe('effect audit write flags', () => {
	const COMMAND = 'effect:audit'

	it.each([[], ['--days', '7'], ['--days=7']])('passes listing %j (ac-7ed0eac7)', (...args) => {
		expect(josh_read_only.refusal([COMMAND, ...args])).toBeUndefined()
	})

	it.each([['--draft', '6476'], ['--draft=6476'], ['--days', '7', '--draft', '6476']])(
		'refuses draft %j (ac-7ed0eac7)',
		(...args) => {
			expect(josh_read_only.refusal([COMMAND, ...args])).toContain('declared write flag')
		},
	)
})

describe('josh help requests', () => {
	it.each([undefined, 'help', '--help', '-h', '--all'])('reads %s as a help request', (command) => {
		expect(josh_read_only.is_help_request(command)).toBe(true)
	})

	it('reads a command name as no help request', () => {
		expect(josh_read_only.is_help_request('ship')).toBe(false)
	})
})

describe('josh registry entries', () => {
	it('finds an alias by the command it expands to', () => {
		expect(josh_read_only.entry_of('ms')).toBe(josh_read_only.entry_of('main:sync'))
		expect(josh_read_only.entry_of('ms')).toBeDefined()
	})

	it('finds no entry for an Object.prototype member', () => {
		expect(josh_read_only.entry_of('constructor')).toBeUndefined()
	})
})
