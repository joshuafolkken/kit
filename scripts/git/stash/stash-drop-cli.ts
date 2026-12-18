import { error_text } from '#scripts/lib/error-message'
import { shell_quote } from '#scripts/lib/shell-quote'
import { git_stash } from './git-stash'
import { stash_args, type Request } from './stash-args'

// `josh stash:drop "<message>"` — drop the one stash whose message matches, and no other. The stack is
// shared by every working tree, so a positional `git stash drop` discards whatever another lane last
// pushed. The entry is read by its commit hash, which never moves, and dropped by the position resolved
// from that hash immediately before the drop (`git_stash.drop_by_hash`). The hash is printed with the
// line that brings the entry back, so a drop stays reversible.

const COMMAND = 'stash:drop'

const DROPPED_VERDICT = 'dropped'
const NO_MATCH_VERDICT = 'no-match'
const AMBIGUOUS_VERDICT = 'ambiguous'

const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1

function report(verdict: string, detail: string): void {
	console.info(verdict)
	console.error(detail)
}

function refuse_with(verdict: string, detail: string): number {
	report(verdict, detail)

	return FAILURE_EXIT_CODE
}

// `git stash store` re-registers the entry under its message without touching the working tree, so
// `stash:pop` reaches it again; the message is single-quoted, so the shell expands nothing in it, and
// `worktree-guard.ts` lets exactly this shape through.
function restore_line(message: string, hash: string): string {
	return `git stash store -m ${shell_quote.single_quoted(message)} ${hash}`
}

async function drop_selected(hash: string, request: Request): Promise<number> {
	if (!(await git_stash.drop_by_hash(hash, request.dir))) {
		return refuse_with(NO_MATCH_VERDICT, `The stash ${hash} left the stack first.`)
	}

	report(
		DROPPED_VERDICT,
		`Dropped "${request.message}" ${hash} — restore it: ${restore_line(request.message, hash)}`,
	)

	return SUCCESS_EXIT_CODE
}

async function answer(request: Request): Promise<number> {
	const selection = git_stash.select(await git_stash.list_by_hash(request.dir), request.message)

	if (selection.kind === 'none') {
		return refuse_with(NO_MATCH_VERDICT, `No stash matches "${request.message}".`)
	}

	if (selection.kind === 'ambiguous') {
		const detail = `More than one stash matches "${request.message}": ${selection.selectors.join(', ')}.`

		return refuse_with(AMBIGUOUS_VERDICT, detail)
	}

	return await drop_selected(selection.selector, request)
}

function refuse(): number {
	console.error(stash_args.usage(COMMAND))

	return FAILURE_EXIT_CODE
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	const parsed = stash_args.read_arguments(argv)
	const request = parsed === undefined ? undefined : stash_args.to_request(parsed)

	if (request === undefined) return refuse()

	try {
		return await answer(request)
	} catch (error) {
		console.error(error_text.message_of(error))

		return FAILURE_EXIT_CODE
	}
}

const stash_drop_cli = {
	AMBIGUOUS_VERDICT,
	DROPPED_VERDICT,
	NO_MATCH_VERDICT,
	run,
}

export { stash_drop_cli }
