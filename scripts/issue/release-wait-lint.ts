import { issue_body_keys } from './issue-body-keys'
import { markdown_section } from './markdown-section'

// joshuafolkken/kit#9721: an acceptance criterion only a published release can meet cannot be met by the
// Issue's own PR, so the merge check parks the lane after the implementation (joshuafolkken/kit#9708,
// joshuafolkken/kit#9715). Refused at filing: a criterion that waits on a later release. Fenced examples
// do not count. `scripts/review/acceptance-map.ts` still stops the merge of one this misses.

const RELEASE_WAIT = /リリース後|変更後のリリース/u

const REWRITE =
	'a criterion only a later release can meet is not met by this Issue’s PR: split it into a follow-up Issue that waits (`measurement.md`, `issue-template.md` → "受け入れ条件とリリース後の条件"), or rewrite it as a condition this PR proves'

// Every release-wait criterion a body has, or an empty array. The heading is read at use, not
// import: the session language may change after import (joshuafolkken/kit#9800).
function problems(body: string): ReadonlyArray<string> {
	const section = markdown_section
		.section_lines(body, issue_body_keys.heading('criteria'))
		.join('\n')

	return markdown_section
		.unfenced_lines(section)
		.map((line) => line.trim())
		.filter((line) => RELEASE_WAIT.test(line))
		.map((line) => `a criterion waits on a release: \`${line}\` — ${REWRITE}`)
}

const release_wait_lint = { problems }

export { release_wait_lint }
