import type { CommandEntry } from './josh-command-types'

// The document-reading and -editing command registry. It is spread into `AI_COMMANDS` so the
// commands stay grouped under the 'AI tools' category. `read:files` and
// `edit:files` are the read/write halves of the round-trip fold.

const BOARD_PAGE_URL = 'http://127.0.0.1:7373/'

const DOCUMENT_COMMANDS: Record<string, CommandEntry> = {
	'doc:section': {
		script: 'scripts/document/document-section-main.ts',
		description: 'Print one section of a markdown document, for a `file.md` → "Heading" reference',
		category: 'AI tools',
		reference: ['<file> <heading>', 'automation', ['none']],
		usage: {
			examples: [
				{ arguments: '<file.md> "<heading>"' },
				{ arguments: 'backlogrun.md "The hand-off"' },
			],
		},
	},
	'code:symbol': {
		script: 'scripts/code/code-symbol-cli.ts',
		description:
			'Print one TypeScript declaration by name, numbered, or list where a name is declared',
		category: 'AI tools',
		reference: ['<file> <name> | <name>', 'automation', ['none']],
		// Parses the repository's sources and prints, so a consultation session can run it.
		is_read_only: true,
		usage: {
			examples: [
				{ arguments: '<file> <name>', note: 'the declaration, its comment block included' },
				{ arguments: '<name>', note: 'every file:line that declares it' },
				{ arguments: 'scripts/code/code-symbol.ts declarations' },
			],
		},
	},
	'read:set': {
		script: 'scripts/document/read-set-cli.ts',
		description: 'Print what an entry point reads before it starts, and what that read costs',
		category: 'AI tools',
		reference: ['[<entry>] [--json | --bytes]', 'automation', ['none']],
		// Reads the repository's documents and prints, so a consultation session can run it.
		is_read_only: true,
		usage: {
			examples: [
				{ arguments: '', note: 'every entry point' },
				{ arguments: 'backlogrun', note: 'one of them' },
				{ arguments: 'backlogrun --json' },
				{ arguments: 'fullrun --bytes', note: 'its total read bytes alone, as the last line' },
			],
		},
	},
	'doc:read': {
		script: 'scripts/document/document-read-cli.ts',
		description:
			'Read a whole document safely: print it, or point at the Read tool when over the Bash cap',
		category: 'AI tools',
		reference: ['<file>', 'automation', ['none']],
		usage: {
			examples: [
				{ arguments: 'CLAUDE.md', note: 'under the cap: prints the document' },
				{ arguments: 'backlogrun.md', note: 'over the cap: prints a directive, no content' },
			],
		},
	},
	'scratch:run': {
		script: 'scripts/scratch/scratch-run-cli.ts',
		description:
			'Run a scratch script that may write only to the scratch directory, with no network or child',
		category: 'AI tools',
		reference: ['<path> [args…]', 'automation', ['files', 'processes']],
		usage: {
			examples: [
				{ arguments: '.josh/tmp/scratch/chart.mjs', note: 'writes only under .josh/tmp/scratch/' },
			],
		},
	},
	'http:local': {
		script: 'scripts/http/http-local-cli.ts',
		description:
			'GET a URL on this machine (127.0.0.1, localhost, [::1]) and print its status and body; other hosts are refused',
		category: 'AI tools',
		reference: ['<url>', 'automation', ['network']],
		usage: {
			examples: [{ arguments: BOARD_PAGE_URL, note: 'checks a server this session started' }],
		},
	},
	'ws:local': {
		script: 'scripts/http/ws-local-cli.ts',
		description:
			"Join a served board's socket on this machine, send draw, and print each message's arrival, size and kind; other hosts are refused",
		category: 'AI tools',
		reference: ['<url> [--seconds <n>] [--keys <key,key…>]', 'automation', ['network']],
		usage: {
			examples: [
				{ arguments: BOARD_PAGE_URL, note: 'reads the board served on 7373 for 5 s' },
				{
					arguments: `${BOARD_PAGE_URL} --seconds 2 --keys rows`,
					note: 'prints the rows body too',
				},
			],
		},
	},
	'scratch:path': {
		script: 'scripts/scratch/scratch-path-cli.ts',
		description:
			'Print a fresh path of its own for a working file a session passes to a *-file argument',
		category: 'AI tools',
		reference: ['<name>', 'automation', ['files']],
		usage: {
			examples: [{ arguments: 'comment.md', note: 'write the file there, then pass that path' }],
		},
	},
	'read:files': {
		script: 'scripts/document/read-files-cli.ts',
		description: 'Read several files in one call so edit targets fold into one turn',
		category: 'AI tools',
		reference: ['<path> [<path> ...]', 'automation', ['none']],
		usage: {
			examples: [
				{
					arguments: 'a.ts b.ts c.ts',
					note: 'under the cap: prints each file under its own header',
				},
				{
					arguments: 'a.ts big.ts',
					note: 'over the cap: prints a directive to Read them in one turn, no content',
				},
			],
		},
	},
	'edit:files': {
		script: 'scripts/document/edit-files-cli.ts',
		description: 'Apply several content-addressed edits from a plan in one call',
		category: 'AI tools',
		reference: ['<plan-path | ->', 'automation', ['none']],
		usage: {
			examples: [
				{
					arguments: 'plan.txt',
					note: 'applies every block in the plan, one line per edit reporting the outcome',
				},
				{ arguments: "- <<'EDITS'", note: 'plan from stdin, then EDITS' },
			],
		},
	},
}

export { DOCUMENT_COMMANDS }
