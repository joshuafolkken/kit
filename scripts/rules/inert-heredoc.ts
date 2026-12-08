import { nested_commands } from './nested-commands'

// joshuafolkken/kit#9539: a call whose one quoted heredoc ends it. A quoted marker (`<<'EOF'`) turns
// expansion off in the body, and the body ends at the call's last line, so nothing runs after it: the
// body is data handed to the first line's stdin. A reviewer writing `cat > /tmp/review-N-r1.md <<'EOF'`
// had its findings prose (`curl …`, `` `gh run rerun` ``) read as commands by `egress`.
//
// `<<-` is not taken: it closes on a tab-indented marker, so a line after it would run. Nor is a marker
// with text glued after its quote (`<<'E'OF` closes on `EOF`), or a head ending in `\`, which joins the
// next line to the head.
const QUOTED_MARKER = /<<'(\w+)'(?=\s|$)/u
const HEREDOC_OPENER = '<<'
const ONE_OPENER = 2
const LINE_CONTINUATION = '\\'

function is_single_line_opener(head: string): boolean {
	const is_one_opener = head.split(HEREDOC_OPENER).length === ONE_OPENER

	return is_one_opener && !head.trimEnd().endsWith(LINE_CONTINUATION)
}

function marker_of(head: string): string | undefined {
	if (!is_single_line_opener(head)) return undefined

	return QUOTED_MARKER.exec(head)?.[1]
}

function closes_at_end(body: ReadonlyArray<string>, marker: string): boolean {
	return body.length > 0 && body.indexOf(marker) === body.length - 1
}

function head_of(command: string): string | undefined {
	const [head = '', ...body] = command.trimEnd().split('\n')
	const marker = marker_of(head)

	return marker !== undefined && closes_at_end(body, marker) ? head : undefined
}

// A reader that stores its stdin and runs none of it.
const DATA_READER = /^(?:cat|pnpm josh review:submit)(?:\s|$)/u

function is_data_reader(head: string): boolean {
	const segments = nested_commands.commands_of(head)
	const [segment = ''] = segments

	return segments.length === 1 && DATA_READER.test(segment.trim())
}

// The text a command check reads: the first line alone when the body only feeds a data reader.
function scanned(command: string): string {
	const head = head_of(command)

	return head !== undefined && is_data_reader(head) ? head : command
}

const inert_heredoc = { head_of, scanned }

export { inert_heredoc }
