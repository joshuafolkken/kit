import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { broad_investigation_shell } from './broad-investigation-shell'

// joshuafolkken/kit#5351: which shell commands are broad investigation. **Both directions matter**:
// a tree search or a read past the cap left unflagged keeps the consultation rate on it, and a narrow
// check flagged leaves the main line unable to verify a cited line.

const { READ_LINE_CAP, is_broad_command, is_location_search } = broad_investigation_shell
const SHORT_LINES = 10
const make_directory = temporary_directory('suite')
const WORK_DIRECTORY = make_directory('broad-investigation-shell-')

function lines(count: number): string {
	return Array.from({ length: count }, (_line, index) => `line ${String(index)}`).join('\n')
}

beforeAll(() => {
	writeFileSync(path.join(WORK_DIRECTORY, 'short.ts'), lines(SHORT_LINES))
	writeFileSync(path.join(WORK_DIRECTORY, 'long.ts'), lines(READ_LINE_CAP * 2))
	// The cap's own count of lines, the last one ended by a final newline.
	writeFileSync(path.join(WORK_DIRECTORY, 'at-cap.ts'), `${lines(READ_LINE_CAP)}\n`)
	mkdirSync(path.join(WORK_DIRECTORY, 'tree'))
	vi.stubEnv('JOSH_HOOK_CWD', WORK_DIRECTORY)
})

afterAll(() => {
	vi.unstubAllEnvs()
})

describe('broad_investigation_shell.is_broad_command — the broad', () => {
	it.each([
		'find . -name "*.ts"',
		'for f in *.ts; do wc -l $f; done',
		'node -e "console.log(1)"',
		'python3 summarize.py',
		'pnpm josh cost:session',
		'pnpm josh ca',
		'grep -rn guard .',
		'grep -n guard tree',
		'rg guard',
		'rg guard tree',
		'sed -n 1,300p short.ts',
		'sed -n 5,$p short.ts',
		'head -n 500 long.ts',
		'tail -n +5 short.ts',
		'cat long.ts',
		'ls && grep -rn guard tree',
		'git diff && rg guard',
		'head -n 300 -q long.ts',
		// joshuafolkken/kit#9215: only the one-frame render is narrow — the live board and other scripts stay broad.
		'node tools/josh/josh-ready.ts run:board',
		'node tools/josh/josh-ready.ts run:board --chat',
		'node scripts/other.ts run:board --frame',
		'node tools/josh/josh-ready.ts run:board --frame && grep -rn guard tree',
		'node other-tools/josh/josh-ready.ts run:board --frame',
		"node -e 'x//tools/josh/josh-ready.ts' run:board --frame",
		'node --print=x tools/josh/josh-ready.ts run:board --frame',
		"node -pe 'x//tools/josh/josh-ready.ts' run:board --frame",
		'node --require=./probe.js tools/josh/josh-ready.ts run:board --frame',
		'NODE_OPTIONS=--require=./probe.js node tools/josh/josh-ready.ts run:board --frame',
		'node --frame',
	])('flags %s', (command) => {
		expect(is_broad_command(command)).toBe(true)
	})
})

describe('broad_investigation_shell.is_broad_command — the narrow', () => {
	it.each([
		'grep -n guard short.ts',
		'rg guard short.ts',
		'sed -n 1,200p long.ts',
		'head -n 50 long.ts',
		'head long.ts',
		'tail -20 long.ts',
		'cat short.ts',
		'cat at-cap.ts',
		'cat <<EOF\nbody\nEOF',
		'git status',
		'git diff | rg TODO',
		// joshuafolkken/kit#7338: a quoted `|` stays in the pattern rather than naming a path.
		'rg "a|b" short.ts',
		"grep -n 'a;b' short.ts",
		// joshuafolkken/kit#9983: a quoted pattern with a space is one word, not a path.
		String.raw`grep -n "pnpm josh\|josh " short.ts | head -15`,
		'grep -n "in scripts" short.ts',
		// joshuafolkken/kit#9215: a consultation main line reads a worktree's terminal UI change itself.
		'node tools/josh/josh-ready.ts run:board --frame --rows 20 --columns 100',
		'cd .claude/worktrees/board && node tools/josh/josh-ready.ts run:board --frame --rows 20 --columns 100',
		'node --disable-warning=ExperimentalWarning /repo/.claude/worktrees/board/tools/josh/josh-ready.ts run:board --frame',
		'pnpm josh run:board --frame --rows 20 --columns 100',
	])('lets %s through', (command) => {
		expect(is_broad_command(command)).toBe(false)
	})
})

// joshuafolkken/kit#10062: a loop of josh operation commands passes; any other loop stays broad.
describe('broad_investigation_shell.is_broad_command — a for loop', () => {
	it.each([
		'for n in 10033 10051; do pnpm josh backlog:triage --apply 10044 --blocked-by $n --reason x; done',
		'for b in a b; do pnpm josh run:handoff brief-path; pnpm josh run:handoff kickoff new --brief-file $b; done',
		'for n in 1 2\ndo\n  pnpm josh issue:read $n\ndone',
		'for n in 1 2; do pnpm josh issue:read $n; done && git log -1',
	])('lets the josh operation loop %s through', (command) => {
		expect(is_broad_command(command)).toBe(false)
	})

	it.each([
		'for f in *.ts; do grep -n guard $f; done',
		'for f in *.ts; do cat $f; done',
		'for f in *.ts; do pnpm josh issue:read 1; cat $f; done',
		'for p in 1 7; do pnpm josh cost:audit --period $p; done',
		'for p in 1 7; do pnpm josh ca --period $p; done',
		'for n in $(grep -rl guard .); do pnpm josh issue:read $n; done',
		'for n in `ls`; do pnpm josh issue:read $n; done',
		'for n in 1 2; do pnpm josh issue:read $n | tail -n +2; done',
		'for n in 1 2; do; done',
	])('flags %s', (command) => {
		expect(is_broad_command(command)).toBe(true)
	})
})

// joshuafolkken/kit#9981: a search printing file names only locates; one that prints content reads.
describe('broad_investigation_shell.is_location_search', () => {
	it.each([
		'grep -rl guard tree | head',
		'grep -l guard tree',
		'grep -r -l guard tree',
		'rg -l guard tree',
		'rg --files-with-matches guard | head -20',
		'grep -rl "two words" tree',
		'grep -ril guard tree',
	])('locates with %s', (command) => {
		expect(is_location_search(command)).toBe(true)
	})

	it.each([
		'grep -rn guard tree',
		'rg -n guard tree',
		'grep -rl guard tree; grep -rn guard tree',
		'grep -rl guard tree | head -500',
		'find tree -name "*.md"',
		'grep -c guard short.ts',
		'git log',
		'rg -thtml -n guard src',
		'rg -n -tlua guard .',
	])('does not locate with %s', (command) => {
		expect(is_location_search(command)).toBe(false)
	})
})
