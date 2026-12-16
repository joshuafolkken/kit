import { execSync } from 'node:child_process'
import { gh_author_association } from '#scripts/gh/gh-author-association'
import { error_text } from '#scripts/lib/error-message'
import { baseline_measure } from './baseline-measure'
import { measure_declaration } from './measure-declaration'
import { session_cite } from './session-cite'
import { trusted_measure_source, type MeasureSource } from './trusted-measure-source'

// Shell measurements require a trusted author and editor. Execute only an explicit declaration in
// that verified snapshot, and log its provenance before invoking the shell, even if it fails.
// One command's budget. A measurement is a count or a digest that answers in seconds when idle, but
// `lane:value` outran a minute while several lanes ran (joshuafolkken/kit#9125), so the bound sits well
// above that; it still stops a stuck command from holding the whole re-measurement open with nothing printed.
const MEASURE_TIMEOUT_MS = 300_000
const DRAFT = 'draft'
const LOCAL_FILER = 'local filer'

interface TrustedBody {
	kind: 'trusted'
	body: string
	issue: string
	author: string
	editor: string
}

type BodyRead = TrustedBody | { kind: 'refused'; reason: string }
// `timed_out` is a measurement error — the command never answered — as against a command that ran and
// failed, which says something about the premise it measures (joshuafolkken/kit#9125).
type CommandRun =
	{ kind: 'ok'; output: string } | { kind: 'failed'; message: string; timed_out?: boolean }

function declared_commands(body: string): Array<string> {
	const baselines = baseline_measure.parse_baselines(body).map((baseline) => baseline.command)
	const declaration = measure_declaration.parse(body)
	const premises = measure_declaration.premises(body).map((premise) => premise.command)
	const declared = declaration === undefined ? [] : [declaration.command]

	return [...baselines, ...declared, ...premises]
}

// The command's stdout, trimmed, or the message a failing or timed-out command threw.
function audit(command: string, source: TrustedBody): void {
	console.error(
		JSON.stringify({
			event: 'trusted-measure',
			issue: source.issue,
			author: source.author,
			editor: source.editor,
			command,
		}),
	)
}

function is_timeout(error: unknown): boolean {
	return error instanceof Error && 'code' in error && error.code === 'ETIMEDOUT'
}

// `cwd` defaults to the process's own directory; `lane:plan` passes the main checkout (joshuafolkken/kit#9846).
function run_command(command: string, source: TrustedBody, cwd?: string): CommandRun {
	if (!declared_commands(source.body).includes(command)) {
		return { kind: 'failed', message: 'command is not declared in the verified issue body' }
	}

	audit(command, source)

	try {
		return {
			kind: 'ok',
			output: execSync(command, { cwd, encoding: 'utf8', timeout: MEASURE_TIMEOUT_MS }).trim(),
		}
	} catch (error) {
		return { kind: 'failed', message: error_text.message_of(error), timed_out: is_timeout(error) }
	}
}

// A body not yet on GitHub, trusted without a read: running its declared commands is the filer running
// them (joshuafolkken/kit#7769). Only the filer's own lines qualify — a caller whose draft is built
// from another issue's body drops or skips that body's commands unless `read_trusted_body` trusts it
// (`premise-judge.ts`). `run_command` still runs only what the body declares.
function drafted(body: string): TrustedBody {
	return { kind: 'trusted', body, issue: DRAFT, author: LOCAL_FILER, editor: LOCAL_FILER }
}

// The run as one printable value: a failure is spelled in place of the output.
function text_of(run: CommandRun): string {
	return run.kind === 'ok' ? run.output : `(command failed: ${run.message})`
}

function is_unedited(source: MeasureSource): boolean {
	return source.lastEditedAt === null && source.editor === null
}

async function trusted_editor(source: MeasureSource): Promise<string | undefined> {
	if (is_unedited(source)) return source.author?.login

	const login = source.editor?.login
	const is_trusted = await gh_author_association.is_trusted({ login, association: 'COLLABORATOR' })

	return is_trusted ? login : undefined
}

async function trusted_author(issue: MeasureSource): Promise<string | undefined> {
	const login = issue.author?.login

	if (login === undefined) return undefined

	const is_trusted = await gh_author_association.is_trusted({
		login,
		association: issue.authorAssociation,
	})

	return is_trusted ? login : undefined
}

// The body, only when its author can write to the repository. A read that fails is refused as well:
// an unknown author is not a trusted one.
async function read_trusted_body(issue_number: string): Promise<BodyRead> {
	const issue = await trusted_measure_source.read(issue_number)

	if (issue === undefined) {
		return { kind: 'refused', reason: `could not read issue ${session_cite.issue(issue_number)}` }
	}

	const author = await trusted_author(issue)

	if (author === undefined) {
		return {
			kind: 'refused',
			reason: `refusing ${session_cite.issue(issue_number)}: untrusted author (${issue.authorAssociation})`,
		}
	}

	const editor = await trusted_editor(issue)

	return editor === undefined
		? {
				kind: 'refused',
				reason: `refusing ${session_cite.issue(issue_number)}: untrusted or unknown last editor`,
			}
		: { kind: 'trusted', body: issue.body, issue: issue_number, author, editor }
}

const trusted_measure = { drafted, read_trusted_body, run_command, text_of }

export type { BodyRead, CommandRun, TrustedBody }
export { trusted_measure }
